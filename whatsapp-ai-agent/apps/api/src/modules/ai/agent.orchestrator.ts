import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { AgentProfile } from '@prisma/client';
import { loadEnv } from '../../config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ConversationsService } from '../messaging/conversations.service';
import { OutboundService, WindowClosedError } from '../messaging/outbound.service';
import { MemoryService } from '../memory/memory.service';
import { ToolRegistry } from '../tools/tool.registry';
import { WhatsAppAccountsService } from '../whatsapp/whatsapp-accounts.service';
import { QuotaService } from '../billing/quota.service';
import { LlmClient, LlmRequest, LlmResponse } from './llm.client';
import { estimateCostMicroUsd, SERVER_FALLBACK_MODELS } from './pricing';
import { buildSystemPrompt, buildTurnContext } from './prompt';

type Param = Anthropic.Beta.Messages.BetaMessageParam;

export interface AgentRunResult {
  status: 'replied' | 'skipped' | 'handoff' | 'disabled' | 'refused' | 'window_closed' | 'no_reply';
  reply?: string;
  toolCalls: string[];
  iterations: number;
}

const FALLBACK_TEXT = 'Gracias por tu mensaje. Una persona de nuestro equipo te responderá en breve.';

/**
 * Orquestador del agente: bucle manual de tool use sobre la Messages API.
 * Se usa el bucle manual (no Managed Agents) porque necesitamos control fino por paso:
 * permisos por tenant, confirmaciones verificadas, auditoría y transferencia a humano.
 */
@Injectable()
export class AgentOrchestrator {
  private readonly logger = new Logger(AgentOrchestrator.name);
  private readonly env = loadEnv();

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmClient,
    private readonly tools: ToolRegistry,
    private readonly memory: MemoryService,
    private readonly outbound: OutboundService,
    private readonly conversations: ConversationsService,
    private readonly accounts: WhatsAppAccountsService,
    private readonly quota: QuotaService,
  ) {}

  async run(tenantId: string, conversationId: string): Promise<AgentRunResult> {
    const toolCalls: string[] = [];
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
      include: { contact: true, tenant: true, whatsappAccount: true },
    });
    if (!conversation || conversation.aiPaused || conversation.status !== 'OPEN') return { status: 'skipped', toolCalls, iterations: 0 };

    const agent = await this.prisma.agentProfile.findFirst({ where: { tenantId, isDefault: true } });
    if (!agent) {
      this.logger.warn(`Tenant ${tenantId} sin agente por defecto`);
      return { status: 'skipped', toolCalls, iterations: 0 };
    }

    // El simulador no tiene número de WhatsApp: sin credenciales (solo texto).
    const creds = conversation.whatsappAccount ? this.accounts.credentials(conversation.whatsappAccount) : null;
    const mem = await this.memory.load(conversationId, this.env.AI_HISTORY_MESSAGES, creds);
    if (mem.pending.length === 0) return { status: 'skipped', toolCalls, iterations: 0 };

    if (!this.llm.enabled) {
      // Sin IA configurada: no simulamos respuestas. Se transfiere a humano.
      await this.conversations.handoff(tenantId, conversationId, 'ai_disabled', 'El agente de IA no está configurado (falta ANTHROPIC_API_KEY).', { type: 'ai' });
      await this.safeSend(tenantId, conversationId, FALLBACK_TEXT);
      return { status: 'disabled', toolCalls, iterations: 0 };
    }

    if (!(await this.quota.canUseAi(tenantId))) {
      await this.conversations.handoff(tenantId, conversationId, 'quota_exceeded', 'Se alcanzó el límite mensual de IA del plan.', { type: 'ai' });
      await this.safeSend(tenantId, conversationId, FALLBACK_TEXT);
      return { status: 'disabled', toolCalls, iterations: 0 };
    }

    const previous = await this.prisma.message.findFirst({
      where: { conversation: { contactId: conversation.contactId }, direction: 'INBOUND', createdAt: { lt: mem.pending[0].createdAt } },
      orderBy: { createdAt: 'desc' },
    });
    const lastSeen = previous?.createdAt ?? null;
    const facts = await this.memory.facts(conversation.contactId);

    const messages: Param[] = [
      ...mem.messages,
      {
        role: 'system',
        content: buildTurnContext({
          nowIso: new Date().toISOString(),
          timezone: conversation.tenant.timezone,
          contactName: conversation.contact.name,
          isReturningCustomer: Boolean(previous),
          daysSinceLastInteraction: lastSeen ? Math.floor((mem.pending[0].createdAt.getTime() - lastSeen.getTime()) / 86_400_000) : null,
          facts,
          audioNotes: mem.audioNotes,
        }),
      },
    ];

    const system = buildSystemPrompt(conversation.tenant.name, agent.instructions);
    const toolDefs = this.tools.definitionsFor(agent.enabledTools);
    const ctx = {
      tenantId,
      conversationId,
      contactId: conversation.contactId,
      timezone: conversation.tenant.timezone,
      recentCustomerTexts: mem.recentCustomerTexts,
    };

    let handedOff = false;
    let finalText = '';
    let iterations = 0;
    for (; iterations < this.env.AI_MAX_TOOL_ITERATIONS; iterations++) {
      const response = await this.call(agent, system, toolDefs, messages, tenantId, conversationId);

      if (response.stop_reason === 'refusal') {
        await this.conversations.handoff(tenantId, conversationId, 'high_risk', 'El modelo declinó responder; revisar manualmente.', { type: 'ai' });
        await this.safeSend(tenantId, conversationId, FALLBACK_TEXT);
        return { status: 'refused', toolCalls, iterations: iterations + 1 };
      }

      messages.push({ role: 'assistant', content: response.content });
      const text = response.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('\n').trim();
      if (text) finalText = text;

      if (response.stop_reason === 'pause_turn') continue;
      if (response.stop_reason !== 'tool_use') break;

      const uses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      // Secuencial: varias herramientas modifican datos y el orden importa.
      for (const use of uses) {
        toolCalls.push(use.name);
        const result = await this.tools.execute(use.name, use.input, ctx, agent.enabledTools);
        if (result.signal === 'handoff') handedOff = true;
        results.push({
          type: 'tool_result',
          tool_use_id: use.id,
          is_error: !result.ok,
          content: JSON.stringify(result.ok ? result.data ?? { ok: true } : { error: result.error }),
        });
      }
      messages.push({ role: 'user', content: results });
    }

    if (!finalText) {
      if (!handedOff) {
        await this.conversations.handoff(tenantId, conversationId, 'uncertainty', 'El agente no produjo una respuesta final.', { type: 'ai' });
      }
      await this.safeSend(tenantId, conversationId, FALLBACK_TEXT);
      return { status: 'no_reply', toolCalls, iterations };
    }

    const sent = await this.safeSend(tenantId, conversationId, finalText);
    if (!sent) return { status: 'window_closed', toolCalls, iterations };
    return { status: handedOff ? 'handoff' : 'replied', reply: finalText, toolCalls, iterations };
  }

  private async call(agent: AgentProfile, system: string, tools: Anthropic.Beta.BetaTool[], messages: Param[], tenantId: string, conversationId: string): Promise<LlmResponse> {
    const model = agent.model || this.env.AI_DEFAULT_MODEL;
    const request: LlmRequest = {
      model,
      max_tokens: 16000,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools,
      messages,
      output_config: { effort: agent.effort as 'low' | 'medium' | 'high' },
      ...(SERVER_FALLBACK_MODELS.has(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    };
    const response = await this.llm.create(request);
    const cost = estimateCostMicroUsd(response.model ?? model, response.usage);
    await this.prisma.aiUsage.create({
      data: {
        tenantId,
        conversationId,
        model: response.model ?? model,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
        costMicroUsd: cost.micro,
        stopReason: response.stop_reason ?? null,
      },
    });
    return response;
  }

  private async safeSend(tenantId: string, conversationId: string, text: string): Promise<boolean> {
    try {
      // El aviso de respaldo es un mensaje del sistema, no una respuesta generada por la IA.
      await this.outbound.sendText(tenantId, conversationId, text, { type: text === FALLBACK_TEXT ? 'SYSTEM' : 'AI' });
      return true;
    } catch (err) {
      if (err instanceof WindowClosedError) {
        this.logger.warn(`Ventana cerrada en ${conversationId}; no se envía texto libre.`);
        return false;
      }
      throw err;
    }
  }
}

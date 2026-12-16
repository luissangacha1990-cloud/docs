import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { ConversationsService } from '../messaging/conversations.service';
import { AutomationsService } from '../automations/automations.service';
import { KnowledgeService } from '../knowledge/knowledge.service';
import { appointmentTools } from './appointments.tools';
import { catalogTools } from './catalog.tools';
import { isConfirmationGenuine } from './confirmation';
import { crmTools } from './crm.tools';
import { knowledgeTools } from './knowledge.tools';
import { orderTools } from './orders.tools';
import { supportTools } from './support.tools';
import { ToolContext, ToolDefinition, ToolResult } from './tool.types';

/**
 * Registro central de herramientas: define el catálogo, aplica permisos por agente,
 * valida argumentos, exige confirmación en acciones sensibles y registra cada ejecución.
 */
@Injectable()
export class ToolRegistry {
  private readonly logger = new Logger(ToolRegistry.name);
  private readonly tools = new Map<string, ToolDefinition>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    conversations: ConversationsService,
    knowledge: KnowledgeService,
    automations: AutomationsService,
  ) {
    for (const t of [
      ...catalogTools(prisma),
      ...orderTools(prisma, (ctx, code) =>
        automations.fire('order.created', { tenantId: ctx.tenantId, contactId: ctx.contactId, conversationId: ctx.conversationId, text: code }).catch((err) => this.logger.error(`Automatizaciones order.created fallaron: ${String(err)}`)),
      ),
      ...crmTools(prisma),
      ...appointmentTools(prisma),
      ...supportTools(prisma, conversations),
      ...knowledgeTools(knowledge),
    ]) {
      if (this.tools.has(t.name)) throw new Error(`Herramienta duplicada: ${t.name}`);
      this.tools.set(t.name, t);
    }
  }

  get names(): string[] {
    return [...this.tools.keys()];
  }

  /** Definiciones para la API, en orden estable (importante para la caché de prompts). */
  definitionsFor(enabled: string[]): Anthropic.Beta.BetaTool[] {
    return this.names
      .filter((n) => enabled.includes(n))
      .sort()
      .map((name) => {
        const t = this.tools.get(name)!;
        const { $schema: _ignored, ...schema } = z.toJSONSchema(t.schema, { io: 'input' }) as Record<string, unknown>;
        return { name, description: t.description, input_schema: schema as Anthropic.Beta.BetaTool.InputSchema };
      });
  }

  async execute(name: string, rawInput: unknown, ctx: ToolContext, enabled: string[]): Promise<ToolResult> {
    const started = Date.now();
    const tool = this.tools.get(name);
    let result: ToolResult;
    let status: 'ok' | 'error' | 'denied' = 'ok';

    if (!tool || !enabled.includes(name)) {
      status = 'denied';
      result = { ok: false, error: `Herramienta no permitida para este agente: ${name}` };
    } else {
      const parsed = tool.schema.safeParse(rawInput);
      if (!parsed.success) {
        status = 'error';
        result = { ok: false, error: `Argumentos inválidos: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}` };
      } else if (
        tool.requiresConfirmation &&
        !isConfirmationGenuine(String((parsed.data as { customer_confirmation_quote?: string }).customer_confirmation_quote ?? ''), ctx.recentCustomerTexts)
      ) {
        status = 'denied';
        result = {
          ok: false,
          error: 'El cliente aún no ha confirmado explícitamente. Muéstrale el resumen y pide su confirmación antes de ejecutar esta acción.',
        };
      } else {
        try {
          result = await tool.run(ctx, parsed.data);
          if (!result.ok) status = 'error';
        } catch (err) {
          status = 'error';
          this.logger.error(`Herramienta ${name} falló: ${(err as Error).message}`);
          // No filtramos detalles internos al modelo.
          result = { ok: false, error: 'Error interno al ejecutar la acción. Ofrece transferir a una persona si es necesario.' };
        }
      }
    }

    await this.prisma.toolExecution.create({
      data: {
        tenantId: ctx.tenantId,
        conversationId: ctx.conversationId,
        toolName: name,
        input: (rawInput ?? {}) as Prisma.InputJsonValue,
        output: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue,
        status,
        durationMs: Date.now() - started,
      },
    });
    if (tool?.mutates && status === 'ok') {
      await this.audit.record({ tenantId: ctx.tenantId, actorType: 'ai', action: `tool.${name}`, entity: 'conversation', entityId: ctx.conversationId });
    }
    return result;
  }
}

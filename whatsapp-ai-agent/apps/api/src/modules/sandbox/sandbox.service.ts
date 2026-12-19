import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AgentScheduler } from '../ai/agent.scheduler';
import { LlmClient } from '../ai/llm.client';

/**
 * Simulador de conversación del panel. Cada usuario del panel tiene un cliente ficticio propio
 * (isSandbox) con el que habla con el agente REAL (Claude, herramientas, catálogo, conocimiento).
 * Las respuestas se muestran en el panel y nunca se envían a WhatsApp. Lo creado durante la prueba
 * (pedidos, tickets, tareas) pertenece al cliente ficticio, se excluye de listas y métricas, y se
 * borra al reiniciar. El consumo de IA es real y se contabiliza.
 */
@Injectable()
export class SandboxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: AgentScheduler,
    private readonly llm: LlmClient,
    private readonly audit: AuditService,
  ) {}

  private waId(userId: string) {
    return `sandbox-${userId}`;
  }

  private async contact(tenantId: string, userId: string) {
    return this.prisma.contact.upsert({
      where: { tenantId_waId: { tenantId, waId: this.waId(userId) } },
      create: { tenantId, waId: this.waId(userId), name: 'Cliente de prueba', source: 'sandbox', isSandbox: true },
      update: {},
    });
  }

  private async conversation(tenantId: string, userId: string) {
    const contact = await this.prisma.contact.findUnique({ where: { tenantId_waId: { tenantId, waId: this.waId(userId) } } });
    if (!contact) return null;
    return this.prisma.conversation.findFirst({ where: { tenantId, contactId: contact.id, isSandbox: true }, orderBy: { createdAt: 'desc' } });
  }

  async send(tenantId: string, userId: string, text: string) {
    const agent = await this.prisma.agentProfile.findFirst({ where: { tenantId, isDefault: true } });
    if (!agent) throw new BadRequestException('No hay un agente configurado para esta empresa.');
    const contact = await this.contact(tenantId, userId);
    const now = new Date();
    let conversation = await this.conversation(tenantId, userId);
    if (!conversation) {
      conversation = await this.prisma.conversation.create({
        data: { tenantId, contactId: contact.id, isSandbox: true, lastInboundAt: now, lastMessageAt: now },
      });
    } else {
      conversation = await this.prisma.conversation.update({ where: { id: conversation.id }, data: { lastInboundAt: now, lastMessageAt: now } });
    }
    await this.prisma.message.create({
      data: { tenantId, conversationId: conversation.id, direction: 'INBOUND', senderType: 'CONTACT', type: 'text', text, status: 'received', createdAt: now },
    });
    // Igual que en WhatsApp: si la conversación está con una persona, la IA no responde.
    const aiWillReply = conversation.status === 'OPEN' && !conversation.aiPaused;
    if (aiWillReply) await this.scheduler.schedule(tenantId, conversation.id);
    return { conversationId: conversation.id, aiWillReply };
  }

  async state(tenantId: string, userId: string) {
    const conversation = await this.conversation(tenantId, userId);
    const base = { aiConfigured: this.llm.enabled };
    if (!conversation) return { ...base, conversation: null, messages: [], toolCalls: [], orders: [] };
    const [messages, toolCalls, orders] = await Promise.all([
      this.prisma.message.findMany({
        where: { tenantId, conversationId: conversation.id },
        orderBy: { createdAt: 'asc' },
        take: 200,
        select: { id: true, direction: true, senderType: true, text: true, createdAt: true },
      }),
      this.prisma.toolExecution
        .findMany({
          where: { tenantId, conversationId: conversation.id },
          orderBy: { createdAt: 'asc' },
          take: 200,
          select: { id: true, toolName: true, status: true, output: true, durationMs: true, createdAt: true },
        })
        .then((rows) =>
          rows.map(({ output, ...r }) => ({ ...r, error: r.status === 'ok' ? null : ((output as { error?: string } | null)?.error ?? null) })),
        ),
      this.prisma.order.findMany({
        where: { tenantId, conversationId: conversation.id },
        select: { id: true, code: true, status: true, amountCents: true, currency: true, brief: true },
      }),
    ]);
    // ¿Hay una respuesta en camino? (último mensaje del cliente sin respuesta posterior)
    const last = messages.at(-1);
    const waiting = !!last && last.direction === 'INBOUND' && conversation.status === 'OPEN' && !conversation.aiPaused;
    return {
      ...base,
      conversation: { id: conversation.id, status: conversation.status, aiPaused: conversation.aiPaused, handoffReason: conversation.handoffReason, summary: conversation.summary },
      waiting,
      messages,
      toolCalls,
      orders,
    };
  }

  /** Borra el cliente ficticio y todo lo que generó (cascada). El registro de uso de IA se conserva. */
  async reset(tenantId: string, userId: string) {
    const conversations = await this.prisma.conversation.findMany({ where: { tenantId, isSandbox: true, contact: { waId: this.waId(userId) } }, select: { id: true } });
    // ToolExecution no tiene relación en cascada: se borra aparte (son datos de la prueba).
    if (conversations.length) await this.prisma.toolExecution.deleteMany({ where: { tenantId, conversationId: { in: conversations.map((c) => c.id) } } });
    const res = await this.prisma.contact.deleteMany({ where: { tenantId, waId: this.waId(userId), isSandbox: true } });
    if (res.count) await this.audit.record({ tenantId, actorType: 'user', actorId: userId, action: 'sandbox.reset', entity: 'contact' });
    return { ok: true };
  }
}

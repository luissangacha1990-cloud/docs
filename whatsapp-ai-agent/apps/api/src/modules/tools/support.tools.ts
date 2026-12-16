import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ConversationsService } from '../messaging/conversations.service';
import { defineTool, ToolDefinition } from './tool.types';

export function supportTools(prisma: PrismaService, conversations: ConversationsService): ToolDefinition[] {
  return [
    defineTool({
      name: 'create_support_ticket',
      description: 'Abre un ticket de soporte para que el equipo lo resuelva (problema con un pedido, cambio en una entrega, duda técnica).',
      schema: z.object({
        subject: z.string().min(1).max(200),
        description: z.string().min(1).max(3000),
        priority: z.enum(['low', 'normal', 'high']).default('normal'),
      }),
      mutates: true,
      async run(ctx, input) {
        const t = await prisma.ticket.create({
          data: { tenantId: ctx.tenantId, contactId: ctx.contactId, conversationId: ctx.conversationId, type: 'SUPPORT', subject: input.subject, description: input.description, priority: input.priority },
        });
        return { ok: true, data: { ticket_id: t.id } };
      },
    }),
    defineTool({
      name: 'register_complaint',
      description: 'Registra formalmente una queja o reclamo del cliente. Después de registrarla, si es delicada, transfiere a una persona.',
      schema: z.object({ subject: z.string().min(1).max(200), description: z.string().min(1).max(3000), severity: z.enum(['normal', 'high']).default('normal') }),
      mutates: true,
      async run(ctx, input) {
        const t = await prisma.ticket.create({
          data: { tenantId: ctx.tenantId, contactId: ctx.contactId, conversationId: ctx.conversationId, type: 'COMPLAINT', subject: input.subject, description: input.description, priority: input.severity === 'high' ? 'high' : 'normal' },
        });
        return { ok: true, data: { complaint_id: t.id } };
      },
    }),
    defineTool({
      name: 'transfer_to_human',
      description: 'Pasa la conversación a una persona del equipo y pausa al asistente. Úsala ante petición explícita del cliente, pagos/reembolsos, quejas delicadas, información contradictoria o incertidumbre importante.',
      schema: z.object({
        reason: z.enum(['customer_request', 'payment_or_refund', 'complaint', 'conflicting_information', 'uncertainty', 'high_risk', 'other']),
        summary: z.string().min(1).max(1500).describe('Resumen para el asesor: qué quiere el cliente, qué se hizo y qué falta'),
      }),
      mutates: true,
      async run(ctx, input) {
        await conversations.handoff(ctx.tenantId, ctx.conversationId, input.reason, input.summary, { type: 'ai' });
        return {
          ok: true,
          signal: 'handoff',
          data: { note: 'Conversación transferida. Informa al cliente que una persona del equipo continuará en cuanto esté disponible. No prometas tiempos exactos.' },
        };
      },
    }),
  ];
}

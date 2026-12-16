import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.service';
import { defineTool, ToolDefinition } from './tool.types';

// Etapas que la IA puede fijar. WON/LOST quedan para personas o eventos verificados (pago).
const AiStages = z.enum(['CONTACTED', 'QUALIFIED', 'INTERESTED', 'PROPOSAL_SENT', 'NEGOTIATION']);

export function crmTools(prisma: PrismaService): ToolDefinition[] {
  return [
    defineTool({
      name: 'create_lead',
      description: 'Registra al cliente como prospecto con su interés comercial (crea una oportunidad).',
      schema: z.object({
        interest: z.string().min(1).max(200).describe('Qué le interesa, en pocas palabras'),
        notes: z.string().max(1000).optional(),
        estimated_value: z.number().nonnegative().optional().describe('Solo si sale de un precio del catálogo'),
      }),
      mutates: true,
      async run(ctx, input) {
        const contact = await prisma.contact.findFirstOrThrow({ where: { id: ctx.contactId, tenantId: ctx.tenantId } });
        const interests = contact.interests.includes(input.interest) ? contact.interests : [...contact.interests, input.interest];
        await prisma.contact.update({ where: { id: contact.id }, data: { interests, stage: contact.stage === 'NEW' ? 'CONTACTED' : contact.stage } });
        const opp = await prisma.opportunity.create({
          data: {
            tenantId: ctx.tenantId,
            contactId: contact.id,
            title: input.interest,
            stage: 'INTERESTED',
            notes: input.notes,
            valueCents: input.estimated_value !== undefined ? Math.round(input.estimated_value * 100) : null,
          },
        });
        return { ok: true, data: { opportunity_id: opp.id } };
      },
    }),
    defineTool({
      name: 'update_lead',
      description: 'Actualiza la etapa comercial, etiquetas o notas del cliente.',
      schema: z.object({
        stage: AiStages.optional(),
        add_tags: z.array(z.string().min(1).max(50)).max(10).optional(),
        note: z.string().max(1000).optional(),
      }),
      mutates: true,
      async run(ctx, input) {
        const contact = await prisma.contact.findFirstOrThrow({ where: { id: ctx.contactId, tenantId: ctx.tenantId } });
        const tags = Array.from(new Set([...contact.tags, ...(input.add_tags ?? [])]));
        const notes = input.note ? [contact.notes, `[IA ${new Date().toISOString().slice(0, 10)}] ${input.note}`].filter(Boolean).join('\n') : contact.notes;
        await prisma.contact.update({ where: { id: contact.id }, data: { tags, notes, ...(input.stage ? { stage: input.stage } : {}) } });
        return { ok: true, data: { stage: input.stage ?? contact.stage, tags } };
      },
    }),
    defineTool({
      name: 'get_customer_history',
      description: 'Historial de este cliente: pedidos, tickets, citas y datos que nos dio. Solo de este cliente.',
      schema: z.object({}),
      mutates: false,
      async run(ctx) {
        const contact = await prisma.contact.findFirstOrThrow({
          where: { id: ctx.contactId, tenantId: ctx.tenantId },
          include: {
            orders: { orderBy: { createdAt: 'desc' }, take: 5, include: { product: { select: { name: true } } } },
            tickets: { orderBy: { createdAt: 'desc' }, take: 5 },
            appointments: { where: { status: 'SCHEDULED' }, orderBy: { startsAt: 'asc' }, take: 5 },
            memories: true,
          },
        });
        return {
          ok: true,
          data: {
            first_contact: contact.firstContactAt.toISOString(),
            stage: contact.stage,
            interests: contact.interests,
            orders: contact.orders.map((o) => ({ code: o.code, product: o.product.name, status: o.status, created_at: o.createdAt.toISOString() })),
            tickets: contact.tickets.map((t) => ({ type: t.type, subject: t.subject, status: t.status })),
            upcoming_appointments: contact.appointments.map((a) => ({ id: a.id, starts_at: a.startsAt.toISOString() })),
            stated_facts: contact.memories.map((m) => ({ key: m.key, value: m.value })),
          },
        };
      },
    }),
    defineTool({
      name: 'remember_customer_fact',
      description: 'Guarda un dato que el cliente afirmó explícitamente y que servirá en el futuro (p.ej. nombre real, preferencia). No guardes suposiciones ni datos sensibles (salud, finanzas, documentos de identidad).',
      schema: z.object({ key: z.string().min(1).max(50).describe('p.ej. nombre, genero_favorito'), value: z.string().min(1).max(300) }),
      mutates: true,
      async run(ctx, input) {
        await prisma.contactMemory.upsert({
          where: { contactId_key: { contactId: ctx.contactId, key: input.key } },
          create: { tenantId: ctx.tenantId, contactId: ctx.contactId, key: input.key, value: input.value, source: 'customer_stated' },
          update: { value: input.value },
        });
        return { ok: true };
      },
    }),
    defineTool({
      name: 'generate_followup_task',
      description: 'Crea una tarea de seguimiento para el equipo humano (p.ej. "llamar mañana", "verificar pago").',
      schema: z.object({ title: z.string().min(1).max(200), due_in_hours: z.number().positive().max(24 * 60).optional() }),
      mutates: true,
      async run(ctx, input) {
        const task = await prisma.task.create({
          data: {
            tenantId: ctx.tenantId,
            contactId: ctx.contactId,
            title: input.title,
            dueAt: input.due_in_hours ? new Date(Date.now() + input.due_in_hours * 3_600_000) : null,
          },
        });
        return { ok: true, data: { task_id: task.id } };
      },
    }),
  ];
}

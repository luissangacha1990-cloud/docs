import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.service';
import { formatLocal, zonedToUtc } from '../../common/time/zoned';
import { confirmationField, defineTool, ToolDefinition } from './tool.types';

// Horario por defecto para citas (p.ej. sesiones de revisión de letra). Configurable en ROADMAP.
const OPEN = '09:00';
const CLOSE = '18:00';
const SLOT_MIN = 30;

export function appointmentTools(prisma: PrismaService): ToolDefinition[] {
  return [
    defineTool({
      name: 'check_availability',
      description: `Horarios libres para una cita en una fecha (YYYY-MM-DD), entre ${OPEN} y ${CLOSE} hora local, bloques de ${SLOT_MIN} min.`,
      schema: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
      mutates: false,
      async run(ctx, input) {
        const start = zonedToUtc(input.date, OPEN, ctx.timezone);
        const end = zonedToUtc(input.date, CLOSE, ctx.timezone);
        const taken = await prisma.appointment.findMany({
          where: { tenantId: ctx.tenantId, status: 'SCHEDULED', startsAt: { lt: end }, endsAt: { gt: start } },
          select: { startsAt: true, endsAt: true },
        });
        const now = Date.now();
        const slots: string[] = [];
        for (let t = start.getTime(); t + SLOT_MIN * 60_000 <= end.getTime(); t += SLOT_MIN * 60_000) {
          const s = t, e = t + SLOT_MIN * 60_000;
          if (s <= now) continue;
          if (taken.some((a) => a.startsAt.getTime() < e && a.endsAt.getTime() > s)) continue;
          slots.push(new Date(s).toISOString());
        }
        return { ok: true, data: { timezone: ctx.timezone, free_slots_utc: slots.slice(0, 18), human_readable: slots.slice(0, 6).map((s) => formatLocal(new Date(s), ctx.timezone)) } };
      },
    }),
    defineTool({
      name: 'schedule_appointment',
      description: 'Agenda una cita en un horario libre (obtenido con check_availability) tras confirmación explícita del cliente.',
      schema: z.object({
        starts_at_utc: z.string().datetime(),
        duration_minutes: z.number().int().min(15).max(180).default(SLOT_MIN),
        notes: z.string().max(500).optional(),
        customer_confirmation_quote: confirmationField,
      }),
      mutates: true,
      requiresConfirmation: true,
      async run(ctx, input) {
        const startsAt = new Date(input.starts_at_utc);
        const endsAt = new Date(startsAt.getTime() + input.duration_minutes * 60_000);
        if (startsAt.getTime() <= Date.now()) return { ok: false, error: 'La hora ya pasó' };
        // Transacción serializable para evitar dobles reservas concurrentes.
        const result = await prisma.$transaction(
          async (tx) => {
            const clash = await tx.appointment.count({ where: { tenantId: ctx.tenantId, status: 'SCHEDULED', startsAt: { lt: endsAt }, endsAt: { gt: startsAt } } });
            if (clash) return null;
            return tx.appointment.create({ data: { tenantId: ctx.tenantId, contactId: ctx.contactId, startsAt, endsAt, notes: input.notes } });
          },
          { isolationLevel: 'Serializable' },
        );
        if (!result) return { ok: false, error: 'Ese horario ya no está disponible; consulta check_availability de nuevo' };
        return { ok: true, data: { appointment_id: result.id, when: formatLocal(startsAt, ctx.timezone) } };
      },
    }),
    defineTool({
      name: 'cancel_appointment',
      description: 'Cancela una cita futura de este cliente tras su confirmación explícita.',
      schema: z.object({ appointment_id: z.string().min(1), customer_confirmation_quote: confirmationField }),
      mutates: true,
      requiresConfirmation: true,
      async run(ctx, input) {
        const updated = await prisma.appointment.updateMany({
          where: { id: input.appointment_id, tenantId: ctx.tenantId, contactId: ctx.contactId, status: 'SCHEDULED' },
          data: { status: 'CANCELLED' },
        });
        if (updated.count === 0) return { ok: false, error: 'Cita no encontrada para este cliente' };
        return { ok: true };
      },
    }),
  ];
}

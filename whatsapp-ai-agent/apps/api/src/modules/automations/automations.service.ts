import { Injectable, Logger } from '@nestjs/common';
import { Automation } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma/prisma.service';
import { OutboundService } from '../messaging/outbound.service';

export const ActiveHoursSchema = z.object({
  from: z.string().regex(/^\d{2}:\d{2}$/),
  to: z.string().regex(/^\d{2}:\d{2}$/),
  days: z.array(z.number().int().min(0).max(6)), // 0 = domingo
});

export const ActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('send_text'), text: z.string().min(1).max(4096) }),
  z.object({ type: z.literal('add_tag'), tag: z.string().min(1).max(50) }),
  z.object({ type: z.literal('create_task'), title: z.string().min(1).max(200), dueInHours: z.number().positive().optional() }),
  z.object({ type: z.literal('pause_ai') }),
]);

export const ConditionsSchema = z.object({
  outsideActiveHours: z.boolean().optional(), // ejecutar solo fuera del horario definido
  insideActiveHours: z.boolean().optional(),
  textContains: z.array(z.string()).optional(),
});

export const TRIGGERS = ['conversation.created', 'message.inbound', 'order.created'] as const;
export type Trigger = (typeof TRIGGERS)[number];

export interface TriggerContext {
  tenantId: string;
  contactId: string;
  conversationId: string;
  text?: string | null;
  now?: Date;
}

/** Hora local (minutos desde 00:00) y día de semana en la zona horaria dada. */
export function localTime(date: Date, timeZone: string): { minutes: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour12: false, hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return { minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')), day: days.indexOf(get('weekday')) };
}

export function isWithinHours(date: Date, timeZone: string, hours: z.infer<typeof ActiveHoursSchema>): boolean {
  const { minutes, day } = localTime(date, timeZone);
  const [fh, fm] = hours.from.split(':').map(Number);
  const [th, tm] = hours.to.split(':').map(Number);
  return hours.days.includes(day) && minutes >= fh * 60 + fm && minutes < th * 60 + tm;
}

export interface AutomationOutcome {
  pausedAi: boolean;
  sentMessages: number;
}

@Injectable()
export class AutomationsService {
  private readonly logger = new Logger(AutomationsService.name);

  constructor(private readonly prisma: PrismaService, private readonly outbound: OutboundService) {}

  async fire(trigger: Trigger, ctx: TriggerContext): Promise<AutomationOutcome> {
    const outcome: AutomationOutcome = { pausedAi: false, sentMessages: 0 };
    const automations = await this.prisma.automation.findMany({ where: { tenantId: ctx.tenantId, trigger, active: true }, orderBy: { createdAt: 'asc' } });
    for (const automation of automations) {
      try {
        const reason = await this.skipReason(automation, ctx);
        if (reason) {
          await this.log(automation, ctx, 'skipped', reason);
          continue;
        }
        const actions = z.array(ActionSchema).parse(automation.actions);
        for (const action of actions) await this.execute(action, ctx, outcome);
        await this.log(automation, ctx, 'success');
      } catch (err) {
        this.logger.error(`Automatización ${automation.id} falló: ${(err as Error).message}`);
        await this.log(automation, ctx, 'failed', (err as Error).message);
      }
    }
    return outcome;
  }

  private async skipReason(a: Automation, ctx: TriggerContext): Promise<string | null> {
    const conditions = ConditionsSchema.parse(a.conditions ?? {});
    const now = ctx.now ?? new Date();
    if (a.activeHours && (conditions.outsideActiveHours || conditions.insideActiveHours)) {
      const inside = isWithinHours(now, a.timezone, ActiveHoursSchema.parse(a.activeHours));
      if (conditions.outsideActiveHours && inside) return 'dentro de horario';
      if (conditions.insideActiveHours && !inside) return 'fuera de horario';
    }
    if (conditions.textContains?.length) {
      const text = (ctx.text ?? '').toLowerCase();
      if (!conditions.textContains.some((w) => text.includes(w.toLowerCase()))) return 'texto no coincide';
    }
    const runs = await this.prisma.automationRun.count({ where: { automationId: a.id, contactId: ctx.contactId, status: 'success' } });
    if (runs >= a.maxRunsPerContact) return 'límite de ejecuciones alcanzado';
    return null;
  }

  private async execute(action: z.infer<typeof ActionSchema>, ctx: TriggerContext, outcome: AutomationOutcome) {
    switch (action.type) {
      case 'send_text':
        await this.outbound.sendText(ctx.tenantId, ctx.conversationId, action.text, { type: 'SYSTEM' });
        outcome.sentMessages++;
        break;
      case 'add_tag': {
        const contact = await this.prisma.contact.findFirstOrThrow({ where: { id: ctx.contactId, tenantId: ctx.tenantId } });
        if (!contact.tags.includes(action.tag)) {
          await this.prisma.contact.update({ where: { id: contact.id }, data: { tags: { push: action.tag } } });
        }
        break;
      }
      case 'create_task':
        await this.prisma.task.create({
          data: {
            tenantId: ctx.tenantId,
            contactId: ctx.contactId,
            title: action.title,
            dueAt: action.dueInHours ? new Date(Date.now() + action.dueInHours * 3_600_000) : null,
          },
        });
        break;
      case 'pause_ai':
        await this.prisma.conversation.update({ where: { id: ctx.conversationId }, data: { aiPaused: true } });
        outcome.pausedAi = true;
        break;
    }
  }

  private log(a: Automation, ctx: TriggerContext, status: string, detail?: string) {
    return this.prisma.automationRun.create({ data: { tenantId: ctx.tenantId, automationId: a.id, contactId: ctx.contactId, status, detail } });
  }
}

import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/auth/decorators';
import { AuthContext } from '../../common/auth/auth.types';
import { PrismaService } from '../../common/prisma/prisma.service';

function range(from?: string, to?: string) {
  const end = to ? new Date(to) : new Date();
  const start = from ? new Date(from) : new Date(end.getTime() - 30 * 86_400_000);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) throw new BadRequestException('Rango de fechas inválido');
  return { start, end };
}

/** Analítica calculada en vivo desde la base de datos. Sin cifras inventadas ni estimadas. */
@ApiTags('analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('overview')
  async overview(@Auth() auth: AuthContext, @Query('from') from?: string, @Query('to') to?: string) {
    const { start, end } = range(from, to);
    const t = auth.tenantId;
    const inRange = { gte: start, lte: end };
    // Las pruebas del simulador no cuentan como actividad de clientes. El uso de IA sí (es gasto real).
    const real = { isSandbox: false };

    const [inbound, outboundAi, outboundHuman, convStarted, convClosed, handoffs, newContacts, opportunities, ordersByStatus, aiUsage, toolErrors, toolTotal, automationRuns] =
      await Promise.all([
        this.prisma.message.count({ where: { tenantId: t, direction: 'INBOUND', createdAt: inRange, conversation: real } }),
        this.prisma.message.count({ where: { tenantId: t, direction: 'OUTBOUND', senderType: 'AI', createdAt: inRange, conversation: real } }),
        this.prisma.message.count({ where: { tenantId: t, direction: 'OUTBOUND', senderType: 'HUMAN', createdAt: inRange, conversation: real } }),
        this.prisma.conversation.count({ where: { tenantId: t, createdAt: inRange, isSandbox: false } }),
        this.prisma.conversation.count({ where: { tenantId: t, createdAt: inRange, status: 'CLOSED', isSandbox: false } }),
        this.prisma.auditLog.count({ where: { tenantId: t, action: 'conversation.handoff', createdAt: inRange, NOT: { metadata: { path: ['sandbox'], equals: true } } } }),
        this.prisma.contact.count({ where: { tenantId: t, firstContactAt: inRange, isSandbox: false } }),
        this.prisma.opportunity.count({ where: { tenantId: t, createdAt: inRange, contact: real } }),
        this.prisma.order.groupBy({ by: ['status'], where: { tenantId: t, createdAt: inRange, contact: real }, _count: { _all: true }, _sum: { amountCents: true } }),
        this.prisma.aiUsage.aggregate({ where: { tenantId: t, createdAt: inRange }, _sum: { inputTokens: true, outputTokens: true, cacheReadTokens: true, cacheWriteTokens: true, costMicroUsd: true }, _count: { _all: true } }),
        this.prisma.toolExecution.count({ where: { tenantId: t, createdAt: inRange, status: 'error' } }),
        this.prisma.toolExecution.count({ where: { tenantId: t, createdAt: inRange } }),
        this.prisma.automationRun.groupBy({ by: ['status'], where: { tenantId: t, createdAt: inRange }, _count: { _all: true } }),
      ]);

    // Tiempo de primera respuesta: para cada mensaje entrante que abre una espera, primera salida posterior.
    const [rt] = await this.prisma.$queryRaw<Array<{ avg_seconds: number | null; samples: bigint }>>`
      SELECT AVG(EXTRACT(EPOCH FROM (o."createdAt" - i."createdAt")))::float AS avg_seconds, COUNT(*) AS samples
      FROM "Message" i
      JOIN LATERAL (
        SELECT m."createdAt" FROM "Message" m
        WHERE m."conversationId" = i."conversationId" AND m."direction" = 'OUTBOUND' AND m."createdAt" > i."createdAt"
        ORDER BY m."createdAt" ASC LIMIT 1
      ) o ON TRUE
      JOIN "Conversation" c ON c."id" = i."conversationId" AND c."isSandbox" = false
      WHERE i."tenantId" = ${t} AND i."direction" = 'INBOUND' AND i."createdAt" BETWEEN ${start} AND ${end}
        AND NOT EXISTS (
          SELECT 1 FROM "Message" p WHERE p."conversationId" = i."conversationId" AND p."direction" = 'INBOUND'
            AND p."createdAt" < i."createdAt"
            AND p."createdAt" > COALESCE((SELECT MAX(q."createdAt") FROM "Message" q WHERE q."conversationId" = i."conversationId" AND q."direction" = 'OUTBOUND' AND q."createdAt" < i."createdAt"), 'epoch')
        )`;

    const s = aiUsage._sum;
    return {
      range: { from: start.toISOString(), to: end.toISOString() },
      messages: { inbound, outboundAi, outboundHuman },
      conversations: {
        started: convStarted,
        closed: convClosed,
        handoffs,
        resolutionRate: convStarted ? convClosed / convStarted : null,
      },
      responseTime: { avgSeconds: rt?.avg_seconds ?? null, samples: Number(rt?.samples ?? 0) },
      crm: { newContacts, opportunities },
      // Pedidos registrados en el periodo por estado. "PAID" lo marca una persona tras verificar el pago.
      orders: ordersByStatus.map((o) => ({ status: o.status, count: o._count._all, amountCents: o._sum.amountCents ?? 0 })),
      ai: {
        calls: aiUsage._count._all,
        inputTokens: s.inputTokens ?? 0,
        outputTokens: s.outputTokens ?? 0,
        cacheReadTokens: s.cacheReadTokens ?? 0,
        cacheWriteTokens: s.cacheWriteTokens ?? 0,
        estimatedCostUsd: (s.costMicroUsd ?? 0) / 1_000_000,
        toolErrors,
        toolExecutions: toolTotal,
      },
      automations: automationRuns.map((r) => ({ status: r.status, count: r._count._all })),
    };
  }
}

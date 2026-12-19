import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface UsageSnapshot {
  periodStart: string;
  conversations: { used: number; limit: number };
  aiTokens: { used: number; limit: number };
  whatsappNumbers: { used: number; limit: number };
  users: { used: number; limit: number };
  aiCostUsd: number;
}

export function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Control de cuotas por plan. Los precios se configuran en Plan; aquí solo se mide consumo real. */
@Injectable()
export class QuotaService {
  constructor(private readonly prisma: PrismaService) {}

  async usage(tenantId: string): Promise<UsageSnapshot> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, include: { plan: true } });
    const since = monthStart();
    const [conversations, ai, numbers, users] = await Promise.all([
      this.prisma.conversation.count({ where: { tenantId, createdAt: { gte: since }, isSandbox: false } }),
      this.prisma.aiUsage.aggregate({ where: { tenantId, createdAt: { gte: since } }, _sum: { inputTokens: true, outputTokens: true, cacheReadTokens: true, cacheWriteTokens: true, costMicroUsd: true } }),
      this.prisma.whatsAppAccount.count({ where: { tenantId } }),
      this.prisma.membership.count({ where: { tenantId } }),
    ]);
    const s = ai._sum;
    return {
      periodStart: since.toISOString(),
      conversations: { used: conversations, limit: tenant.plan.maxConversationsMo },
      aiTokens: { used: (s.inputTokens ?? 0) + (s.outputTokens ?? 0) + (s.cacheReadTokens ?? 0) + (s.cacheWriteTokens ?? 0), limit: tenant.plan.maxAiTokensMo },
      whatsappNumbers: { used: numbers, limit: tenant.plan.maxWhatsAppNumbers },
      users: { used: users, limit: tenant.plan.maxUsers },
      aiCostUsd: (s.costMicroUsd ?? 0) / 1_000_000,
    };
  }

  async canUseAi(tenantId: string): Promise<boolean> {
    const u = await this.usage(tenantId);
    return u.aiTokens.used < u.aiTokens.limit && u.conversations.used <= u.conversations.limit;
  }

  async hasFeature(tenantId: string, feature: string): Promise<boolean> {
    const t = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, include: { plan: true } });
    return t.plan.features.includes(feature);
  }
}

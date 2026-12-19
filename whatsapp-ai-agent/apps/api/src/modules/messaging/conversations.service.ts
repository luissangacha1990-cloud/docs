import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, WhatsAppAccount } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { InboundMessage } from '../whatsapp/whatsapp.types';
import { detectConsentChange } from './opt-out';

export const WINDOW_MS = 24 * 60 * 60 * 1000;

export function extractText(m: InboundMessage): string | null {
  return (
    m.text?.body ??
    m.image?.caption ??
    m.document?.caption ??
    m.video?.caption ??
    m.button?.text ??
    m.interactive?.button_reply?.title ??
    m.interactive?.list_reply?.title ??
    null
  );
}

export function mediaOf(m: InboundMessage): { id: string; mime?: string; filename?: string } | null {
  const media = m.image ?? m.audio ?? m.document ?? m.video ?? m.sticker;
  return media ? { id: media.id, mime: media.mime_type, filename: media.filename } : null;
}

@Injectable()
export class ConversationsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Registra un mensaje entrante de forma idempotente (waMessageId único). */
  async recordInbound(account: WhatsAppAccount, msg: InboundMessage, contactName?: string) {
    const tenantId = account.tenantId;
    // La marca de Meta tiene precisión de segundos: sirve para la ventana de 24 h (criterio
    // conservador), pero el orden de la conversación usa la hora de recepción del servidor.
    const now = new Date();
    const waTime = new Date(Number(msg.timestamp) * 1000 || now.getTime());

    const existing = await this.prisma.message.findUnique({ where: { waMessageId: msg.id } });
    if (existing) return { duplicate: true as const, message: existing };

    const contact = await this.prisma.contact.upsert({
      where: { tenantId_waId: { tenantId, waId: msg.from } },
      create: { tenantId, waId: msg.from, name: contactName, firstContactAt: now, lastInteractionAt: now },
      update: { lastInteractionAt: now, ...(contactName ? { name: contactName } : {}) },
    });

    let conversation = await this.prisma.conversation.findFirst({
      where: { tenantId, contactId: contact.id, whatsappAccountId: account.id, status: { in: ['OPEN', 'HANDOFF'] } },
      orderBy: { lastMessageAt: 'desc' },
    });
    const isNewConversation = !conversation;
    if (!conversation) {
      conversation = await this.prisma.conversation.create({
        data: { tenantId, contactId: contact.id, whatsappAccountId: account.id, lastInboundAt: waTime, lastMessageAt: now },
      });
    } else {
      conversation = await this.prisma.conversation.update({
        where: { id: conversation.id },
        data: { lastInboundAt: waTime, lastMessageAt: now },
      });
    }

    const media = mediaOf(msg);
    let message;
    try {
      message = await this.prisma.message.create({
        data: {
          tenantId,
          conversationId: conversation.id,
          direction: 'INBOUND',
          senderType: 'CONTACT',
          type: msg.type,
          text: extractText(msg),
          mediaId: media?.id,
          mediaMime: media?.mime,
          waMessageId: msg.id,
          status: 'received',
          metadata: { waTimestamp: waTime.toISOString(), ...(media?.filename ? { filename: media.filename } : {}) },
          createdAt: now,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const dup = await this.prisma.message.findUniqueOrThrow({ where: { waMessageId: msg.id } });
        return { duplicate: true as const, message: dup };
      }
      throw err;
    }

    const consent = detectConsentChange(message.text);
    if (consent) {
      await this.prisma.contact.update({
        where: { id: contact.id },
        data:
          consent === 'opt_out'
            ? { optedOut: true, marketingConsent: false, consentUpdatedAt: now }
            : { optedOut: false, marketingConsent: true, consentUpdatedAt: now },
      });
      await this.audit.record({ tenantId, actorType: 'system', action: `consent.${consent}`, entity: 'contact', entityId: contact.id });
    }

    return { duplicate: false as const, message, conversation, contact, isNewConversation, consent };
  }

  async getForTenant(tenantId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
      include: { contact: true },
    });
    if (!conversation) throw new NotFoundException('Conversación no encontrada');
    return conversation;
  }

  /** Transferencia a humano: pausa la IA y deja motivo + resumen visibles para el asesor. */
  async handoff(tenantId: string, conversationId: string, reason: string, summary: string | null, actor: { type: 'ai' | 'user'; id?: string }) {
    const current = await this.getForTenant(tenantId, conversationId);
    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { status: 'HANDOFF', aiPaused: true, handoffReason: reason, ...(summary ? { summary } : {}) },
    });
    // `sandbox` permite excluir las pruebas del simulador de la analítica.
    await this.audit.record({ tenantId, actorType: actor.type, actorId: actor.id, action: 'conversation.handoff', entity: 'conversation', entityId: conversationId, metadata: { reason, ...(current.isSandbox ? { sandbox: true } : {}) } });
    return updated;
  }

  async assign(tenantId: string, conversationId: string, userId: string) {
    await this.getForTenant(tenantId, conversationId);
    const member = await this.prisma.membership.findUnique({ where: { userId_tenantId: { userId, tenantId } } });
    if (!member) throw new BadRequestException('El usuario no pertenece a la empresa');
    const updated = await this.prisma.conversation.update({ where: { id: conversationId }, data: { assignedUserId: userId, aiPaused: true, status: 'HANDOFF' } });
    await this.audit.record({ tenantId, actorType: 'user', actorId: userId, action: 'conversation.assigned', entity: 'conversation', entityId: conversationId });
    return updated;
  }

  async returnToAi(tenantId: string, conversationId: string, userId: string) {
    await this.getForTenant(tenantId, conversationId);
    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { status: 'OPEN', aiPaused: false, handoffReason: null, assignedUserId: null },
    });
    await this.audit.record({ tenantId, actorType: 'user', actorId: userId, action: 'conversation.returned_to_ai', entity: 'conversation', entityId: conversationId });
    return updated;
  }

  async close(tenantId: string, conversationId: string, userId: string) {
    await this.getForTenant(tenantId, conversationId);
    const updated = await this.prisma.conversation.update({ where: { id: conversationId }, data: { status: 'CLOSED' } });
    await this.audit.record({ tenantId, actorType: 'user', actorId: userId, action: 'conversation.closed', entity: 'conversation', entityId: conversationId });
    return updated;
  }

  isWindowOpen(lastInboundAt: Date | null, now = new Date()): boolean {
    return !!lastInboundAt && now.getTime() - lastInboundAt.getTime() < WINDOW_MS;
  }
}

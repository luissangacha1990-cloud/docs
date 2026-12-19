import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { SenderType } from '@prisma/client';
import { Queue } from 'bullmq';
import { PrismaService } from '../../common/prisma/prisma.service';
import { OUTBOUND_JOB_OPTS, OutboundJob, QUEUES } from '../queues/queues';
import { ConversationsService } from './conversations.service';

export class WindowClosedError extends Error {
  constructor() {
    super('La ventana de atención de 24 h está cerrada: solo se pueden enviar plantillas aprobadas.');
  }
}

/**
 * Punto único de salida. Persiste el mensaje como "queued" y lo entrega el worker de
 * salida con reintentos. Aplica la regla de ventana de 24 h de Meta.
 */
@Injectable()
export class OutboundService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    @InjectQueue(QUEUES.outbound) private readonly queue: Queue<OutboundJob>,
  ) {}

  async sendText(tenantId: string, conversationId: string, text: string, sender: { type: SenderType; userId?: string }) {
    const conversation = await this.conversations.getForTenant(tenantId, conversationId);
    if (!this.conversations.isWindowOpen(conversation.lastInboundAt)) throw new WindowClosedError();
    const message = await this.prisma.message.create({
      data: {
        tenantId,
        conversationId,
        direction: 'OUTBOUND',
        senderType: sender.type,
        senderUserId: sender.userId,
        type: 'text',
        text: text.slice(0, 4096), // límite de WhatsApp para texto
        status: 'queued',
      },
    });
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date() } });
    await this.queue.add('send', { messageId: message.id }, { ...OUTBOUND_JOB_OPTS, jobId: message.id });
    return message;
  }

  /**
   * Archivo (audio o documento) guardado en FileStorage. El worker lo sube a Meta y lo envía.
   * Igual que el texto libre, solo dentro de la ventana de 24 h.
   */
  async sendMedia(
    tenantId: string,
    conversationId: string,
    media: { kind: 'audio' | 'document'; storageKey: string; mimeType: string; filename: string; caption?: string },
    sender: { type: SenderType; userId?: string },
  ) {
    const conversation = await this.conversations.getForTenant(tenantId, conversationId);
    if (!this.conversations.isWindowOpen(conversation.lastInboundAt)) throw new WindowClosedError();
    const message = await this.prisma.message.create({
      data: {
        tenantId,
        conversationId,
        direction: 'OUTBOUND',
        senderType: sender.type,
        senderUserId: sender.userId,
        type: media.kind,
        // Texto descriptivo para el historial (panel y memoria del agente).
        text: `[Archivo enviado al cliente: ${media.filename}]${media.caption ? ` ${media.caption}` : ''}`,
        mediaMime: media.mimeType,
        status: 'queued',
        metadata: { storageKey: media.storageKey, filename: media.filename, caption: media.caption ?? null },
      },
    });
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date() } });
    await this.queue.add('send', { messageId: message.id }, { ...OUTBOUND_JOB_OPTS, jobId: message.id });
    return message;
  }

  /** Plantillas aprobadas: únicas permitidas fuera de la ventana. Marketing exige consentimiento. */
  async sendTemplate(
    tenantId: string,
    conversationId: string,
    template: { name: string; language: string; category: 'utility' | 'marketing' | 'authentication'; components?: unknown[] },
    sender: { type: SenderType; userId?: string },
  ) {
    const conversation = await this.conversations.getForTenant(tenantId, conversationId);
    if (template.category === 'marketing' && (!conversation.contact.marketingConsent || conversation.contact.optedOut)) {
      throw new Error('El contacto no ha dado consentimiento para mensajes de marketing.');
    }
    const message = await this.prisma.message.create({
      data: {
        tenantId,
        conversationId,
        direction: 'OUTBOUND',
        senderType: sender.type,
        senderUserId: sender.userId,
        type: 'template',
        text: `[plantilla:${template.name}]`,
        status: 'queued',
        metadata: { template: { name: template.name, language: template.language, components: template.components ?? [] } } as object,
      },
    });
    await this.queue.add('send', { messageId: message.id }, { ...OUTBOUND_JOB_OPTS, jobId: message.id });
    return message;
  }
}

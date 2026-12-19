import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { OutboundService, WindowClosedError } from '../messaging/outbound.service';
import { FileStorage } from '../storage/file-storage';
import { uploadedFilename } from '../../common/upload/filename';

/** Formatos que WhatsApp acepta como audio (máx. 16 MB). */
export const WA_AUDIO_MIME = new Set(['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/amr']);
export const DELIVERABLE_MIME = new Set([...WA_AUDIO_MIME, 'audio/wav', 'audio/x-wav', 'audio/x-m4a', 'video/mp4', 'application/pdf', 'application/zip']);
export const WA_AUDIO_MAX = 16 * 1024 * 1024;
export const WA_DOCUMENT_MAX = 100 * 1024 * 1024;

/** Estados en los que una persona puede pedir que se avise al cliente, con texto basado solo en datos del pedido. */
const NOTIFIABLE: Partial<Record<OrderStatus, (o: { code: string; product: string; deliveryDays: number | null }) => string>> = {
  PAID: (o) =>
    `¡Recibimos tu pago del pedido ${o.code}! Ya empezamos a trabajar en tu ${o.product}.` +
    (o.deliveryDays ? ` El tiempo de entrega es de ${o.deliveryDays} días.` : ''),
  IN_PRODUCTION: (o) => `Tu pedido ${o.code} ya está en producción. Te avisaremos por aquí cuando esté listo.`,
  CANCELLED: (o) => `Tu pedido ${o.code} fue cancelado. Si tienes alguna duda, responde a este mensaje.`,
};

export type NotifyResult = { notified: true } | { notified: false; reason: 'not_applicable' | 'no_conversation' | 'window_closed' };

/** Entrega del archivo final del pedido (la canción) y avisos de estado al cliente por WhatsApp. */
@Injectable()
export class OrderDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly outbound: OutboundService,
    private readonly audit: AuditService,
  ) {}

  private async order(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId }, include: { product: true } });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    return order;
  }

  /** Conversación del pedido o, si no consta, la más reciente del contacto. */
  private async conversationFor(order: { tenantId: string; contactId: string; conversationId: string | null }) {
    if (order.conversationId) {
      const c = await this.prisma.conversation.findFirst({ where: { id: order.conversationId, tenantId: order.tenantId } });
      if (c) return c;
    }
    return this.prisma.conversation.findFirst({ where: { tenantId: order.tenantId, contactId: order.contactId }, orderBy: { lastMessageAt: 'desc' } });
  }

  async attach(tenantId: string, userId: string, orderId: string, file: { buffer: Buffer; mimetype: string; originalname: string; size: number }) {
    const order = await this.order(tenantId, orderId);
    const name = uploadedFilename(file.originalname);
    if (!DELIVERABLE_MIME.has(file.mimetype)) throw new BadRequestException(`Formato no admitido (${file.mimetype}). Usa MP3, M4A, WAV, OGG, MP4, PDF o ZIP.`);
    if (file.size > WA_DOCUMENT_MAX) throw new BadRequestException('WhatsApp admite archivos de hasta 100 MB.');
    const safeName = name.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-100) || 'archivo';
    const key = `tenants/${tenantId}/orders/${order.id}/${randomBytes(6).toString('hex')}-${safeName}`;
    await this.storage.put(key, file.buffer);
    let updated;
    try {
      updated = await this.prisma.order.update({
        where: { id: order.id },
        data: { deliverableKey: key, deliverableName: name.slice(0, 200), deliverableMime: file.mimetype, deliverableSize: file.size },
      });
    } catch (err) {
      await this.storage.remove(key).catch(() => undefined); // sin huérfanos; el archivo anterior sigue intacto
      throw err;
    }
    // El anterior se borra solo cuando el pedido ya apunta al nuevo.
    if (order.deliverableKey) await this.storage.remove(order.deliverableKey).catch(() => undefined);
    await this.audit.record({ tenantId, actorType: 'user', actorId: userId, action: 'order.deliverable_attached', entity: 'order', entityId: order.id, metadata: { name, size: file.size, mime: file.mimetype } });
    return updated;
  }

  async deliver(tenantId: string, userId: string, orderId: string, opts: { as: 'audio' | 'document'; caption?: string }) {
    const order = await this.order(tenantId, orderId);
    if (!order.deliverableKey || !order.deliverableMime || !order.deliverableName) throw new BadRequestException('Primero sube el archivo del pedido.');
    if (!['PAID', 'IN_PRODUCTION', 'DELIVERED'].includes(order.status)) {
      throw new BadRequestException('Solo se entregan pedidos con el pago verificado (estado Pagado o En producción).');
    }
    if (opts.as === 'audio' && (!WA_AUDIO_MIME.has(order.deliverableMime) || (order.deliverableSize ?? 0) > WA_AUDIO_MAX)) {
      throw new BadRequestException('Como audio, WhatsApp solo admite MP3, M4A, AAC, OGG o AMR de hasta 16 MB. Envíalo como documento.');
    }
    const conversation = await this.conversationFor(order);
    if (!conversation) throw new BadRequestException('El cliente no tiene conversación de WhatsApp.');
    const sender = { type: 'HUMAN' as const, userId };
    try {
      // El audio no lleva texto: el mensaje va antes como texto aparte.
      if (opts.as === 'audio' && opts.caption) await this.outbound.sendText(tenantId, conversation.id, opts.caption, sender);
      await this.outbound.sendMedia(
        tenantId,
        conversation.id,
        { kind: opts.as, storageKey: order.deliverableKey, mimeType: order.deliverableMime, filename: order.deliverableName, caption: opts.as === 'document' ? opts.caption : undefined },
        sender,
      );
    } catch (err) {
      if (err instanceof WindowClosedError) {
        throw new BadRequestException('Han pasado más de 24 h desde el último mensaje del cliente: envía primero una plantilla aprobada y entrega cuando responda.');
      }
      throw err;
    }
    const updated = await this.prisma.order.update({ where: { id: order.id }, data: { status: 'DELIVERED', deliveredAt: new Date() } });
    await this.audit.record({ tenantId, actorType: 'user', actorId: userId, action: 'order.delivered', entity: 'order', entityId: order.id, metadata: { as: opts.as, from: order.status, conversationId: conversation.id } });
    return updated;
  }

  /** Borra los archivos entregables de un contacto (supresión de datos). */
  async removeFilesForContact(tenantId: string, contactId: string): Promise<void> {
    const orders = await this.prisma.order.findMany({ where: { tenantId, contactId, deliverableKey: { not: null } }, select: { deliverableKey: true } });
    for (const o of orders) await this.storage.remove(o.deliverableKey!);
  }

  /** Aviso opcional al cliente tras un cambio de estado hecho por una persona. Nunca falla el cambio de estado. */
  async notifyStatus(tenantId: string, userId: string, orderId: string): Promise<NotifyResult> {
    const order = await this.order(tenantId, orderId);
    const template = NOTIFIABLE[order.status];
    if (!template) return { notified: false, reason: 'not_applicable' };
    const conversation = await this.conversationFor(order);
    if (!conversation) return { notified: false, reason: 'no_conversation' };
    try {
      await this.outbound.sendText(tenantId, conversation.id, template({ code: order.code, product: order.product.name, deliveryDays: order.product.deliveryDays }), { type: 'HUMAN', userId });
    } catch (err) {
      if (err instanceof WindowClosedError) return { notified: false, reason: 'window_closed' };
      throw err;
    }
    return { notified: true };
  }
}

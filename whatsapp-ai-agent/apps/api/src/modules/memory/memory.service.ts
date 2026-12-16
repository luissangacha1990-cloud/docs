import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { Message } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { WhatsAppGateway } from '../whatsapp/whatsapp.gateway';
import { WhatsAppCredentials } from '../whatsapp/whatsapp.types';

type Param = Anthropic.Beta.Messages.BetaMessageParam;
type UserBlock = Anthropic.Beta.Messages.BetaContentBlockParam;

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

export interface ConversationMemory {
  messages: Param[];
  /** Mensajes del cliente aún sin respuesta (los que disparan este turno). */
  pending: Message[];
  recentCustomerTexts: string[];
  audioNotes: string[];
}

/**
 * Memoria de conversación: ventana de mensajes recientes convertida al formato de la API.
 * Los mensajes de personas del equipo se marcan como tales; la media pendiente se adjunta.
 */
@Injectable()
export class MemoryService {
  private readonly logger = new Logger(MemoryService.name);

  constructor(private readonly prisma: PrismaService, private readonly gateway: WhatsAppGateway) {}

  async load(conversationId: string, limit: number, creds: WhatsAppCredentials | null): Promise<ConversationMemory> {
    const rows = (
      await this.prisma.message.findMany({ where: { conversationId }, orderBy: { createdAt: 'desc' }, take: limit })
    ).reverse();

    const lastReplyIdx = rows.map((r) => r.direction).lastIndexOf('OUTBOUND');
    const pending = rows.slice(lastReplyIdx + 1).filter((r) => r.direction === 'INBOUND');
    const recentCustomerTexts = rows.filter((r) => r.direction === 'INBOUND' && r.text).slice(-6).map((r) => r.text!);
    const audioNotes: string[] = [];

    const messages: Param[] = [];
    for (const row of rows) {
      const isPending = pending.includes(row);
      if (row.direction === 'INBOUND') {
        const blocks = await this.inboundBlocks(row, isPending ? creds : null, audioNotes);
        messages.push({ role: 'user', content: blocks });
      } else if (row.type !== 'template') {
        const prefix = row.senderType === 'HUMAN' ? '(Mensaje enviado por una persona del equipo) ' : '';
        if (row.text) messages.push({ role: 'assistant', content: prefix + row.text });
      }
    }
    while (messages.length && messages[0].role !== 'user') messages.shift();
    return { messages, pending, recentCustomerTexts, audioNotes };
  }

  private async inboundBlocks(row: Message, creds: WhatsAppCredentials | null, audioNotes: string[]): Promise<UserBlock[]> {
    const blocks: UserBlock[] = [];
    if (row.type === 'audio') {
      const audio = (row.metadata as { audio?: string } | null)?.audio;
      if (row.text) blocks.push({ type: 'text', text: `[Nota de voz transcrita automáticamente] ${row.text}` });
      else {
        blocks.push({ type: 'text', text: '[El cliente envió una nota de voz que no se pudo transcribir]' });
        if (creds) audioNotes.push(`La última nota de voz no pudo transcribirse (${audio ?? 'desconocido'}). Pide amablemente que lo escriba.`);
      }
      return blocks;
    }
    if (row.mediaId && creds && (row.type === 'image' || row.type === 'document' || row.type === 'sticker')) {
      try {
        const media = await this.gateway.downloadMedia(creds, row.mediaId);
        if (media.data.length <= MAX_MEDIA_BYTES) {
          if (IMAGE_MIME.has(media.mimeType)) {
            blocks.push({ type: 'image', source: { type: 'base64', media_type: media.mimeType as 'image/jpeg', data: media.data.toString('base64') } });
          } else if (media.mimeType === 'application/pdf') {
            blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: media.data.toString('base64') } });
          }
        }
      } catch (err) {
        this.logger.warn(`No se pudo descargar media ${row.mediaId}: ${(err as Error).message}`);
      }
    }
    if (row.mediaId && blocks.length === 0) blocks.push({ type: 'text', text: `[El cliente envió un archivo de tipo ${row.type} que no se puede visualizar]` });
    if (row.text) blocks.push({ type: 'text', text: row.text });
    if (blocks.length === 0) blocks.push({ type: 'text', text: `[Mensaje de tipo ${row.type} sin contenido de texto]` });
    return blocks;
  }

  async facts(contactId: string) {
    return this.prisma.contactMemory.findMany({ where: { contactId }, select: { key: true, value: true }, orderBy: { key: 'asc' } });
  }
}

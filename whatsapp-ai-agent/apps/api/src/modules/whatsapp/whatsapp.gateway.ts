import { Injectable } from '@nestjs/common';
import { loadEnv } from '../../config/env';
import { WhatsAppApiError, WhatsAppCredentials } from './whatsapp.types';

export interface OutboundMedia {
  kind: 'audio' | 'document';
  mediaId: string;
  filename?: string;
  caption?: string;
}

/** Puerto hacia WhatsApp. Permite sustituir la implementación HTTP en pruebas. */
export abstract class WhatsAppGateway {
  abstract sendText(creds: WhatsAppCredentials, to: string, body: string, replyTo?: string): Promise<string>;
  abstract sendTemplate(creds: WhatsAppCredentials, to: string, name: string, language: string, components?: unknown[]): Promise<string>;
  /** Sube un archivo a Meta y devuelve su media id (válido ~30 días). */
  abstract uploadMedia(creds: WhatsAppCredentials, data: Buffer, mimeType: string, filename: string): Promise<string>;
  abstract sendMedia(creds: WhatsAppCredentials, to: string, media: OutboundMedia): Promise<string>;
  abstract downloadMedia(creds: WhatsAppCredentials, mediaId: string): Promise<{ data: Buffer; mimeType: string }>;
  abstract markRead(creds: WhatsAppCredentials, waMessageId: string): Promise<void>;
}

// Códigos de Meta que indican límite de tasa / temporales.
const RETRIABLE_META_CODES = new Set([4, 80007, 130429, 131048, 131056, 133004, 2]);

/** Adaptador oficial: WhatsApp Business Platform Cloud API (graph.facebook.com). */
@Injectable()
export class CloudApiWhatsAppGateway extends WhatsAppGateway {
  private readonly base = `${loadEnv().WHATSAPP_GRAPH_BASE_URL}/${loadEnv().WHATSAPP_GRAPH_VERSION}`;

  async sendText(creds: WhatsAppCredentials, to: string, body: string, replyTo?: string): Promise<string> {
    return this.sendMessage(creds, {
      to,
      type: 'text',
      text: { body, preview_url: false },
      ...(replyTo ? { context: { message_id: replyTo } } : {}),
    });
  }

  async sendTemplate(creds: WhatsAppCredentials, to: string, name: string, language: string, components?: unknown[]): Promise<string> {
    return this.sendMessage(creds, { to, type: 'template', template: { name, language: { code: language }, components } });
  }

  async uploadMedia(creds: WhatsAppCredentials, data: Buffer, mimeType: string, filename: string): Promise<string> {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mimeType);
    form.append('file', new Blob([new Uint8Array(data)], { type: mimeType }), filename);
    const json = (await this.request(creds, `/${creds.phoneNumberId}/media`, { method: 'POST', body: form }, 120_000)) as { id?: string };
    if (!json.id) throw new WhatsAppApiError('Respuesta de Meta sin id de media', 502, true);
    return json.id;
  }

  async sendMedia(creds: WhatsAppCredentials, to: string, media: OutboundMedia): Promise<string> {
    // Audio de WhatsApp no admite caption ni nombre de archivo; documento sí.
    const body =
      media.kind === 'audio'
        ? { id: media.mediaId }
        : { id: media.mediaId, filename: media.filename, ...(media.caption ? { caption: media.caption } : {}) };
    return this.sendMessage(creds, { to, type: media.kind, [media.kind]: body });
  }

  async markRead(creds: WhatsAppCredentials, waMessageId: string): Promise<void> {
    await this.request(creds, `/${creds.phoneNumberId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: waMessageId }),
    });
  }

  async downloadMedia(creds: WhatsAppCredentials, mediaId: string): Promise<{ data: Buffer; mimeType: string }> {
    const meta = (await this.request(creds, `/${mediaId}`, { method: 'GET' })) as { url: string; mime_type: string; file_size?: number };
    if (meta.file_size && meta.file_size > 20 * 1024 * 1024) {
      throw new WhatsAppApiError('Archivo demasiado grande para procesar', 413, false);
    }
    const res = await fetch(meta.url, { headers: { Authorization: `Bearer ${creds.accessToken}` } });
    if (!res.ok) throw new WhatsAppApiError(`Descarga de media falló (${res.status})`, res.status, res.status >= 500 || res.status === 429);
    return { data: Buffer.from(await res.arrayBuffer()), mimeType: meta.mime_type };
  }

  private async sendMessage(creds: WhatsAppCredentials, payload: Record<string, unknown>): Promise<string> {
    const json = (await this.request(creds, `/${creds.phoneNumberId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
    })) as { messages?: Array<{ id: string }> };
    const id = json.messages?.[0]?.id;
    if (!id) throw new WhatsAppApiError('Respuesta de Meta sin id de mensaje', 502, true);
    return id;
  }

  private async request(creds: WhatsAppCredentials, path: string, init: RequestInit, timeoutMs = 15_000): Promise<unknown> {
    let res: Response;
    const isForm = init.body instanceof FormData; // fetch pone el boundary multipart
    try {
      res = await fetch(`${this.base}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${creds.accessToken}`, ...(isForm ? {} : { 'Content-Type': 'application/json' }) },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new WhatsAppApiError(`Error de red con Meta: ${(err as Error).message}`, 0, true);
    }
    const text = await res.text();
    let json: { error?: { code?: number; message?: string } } & Record<string, unknown> = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      if (res.ok) throw new WhatsAppApiError('Respuesta de Meta no es JSON', 502, true);
    }
    if (!res.ok) {
      const code: number | undefined = json?.error?.code;
      const retriable = res.status === 429 || res.status >= 500 || (code !== undefined && RETRIABLE_META_CODES.has(code));
      throw new WhatsAppApiError(json?.error?.message ?? `HTTP ${res.status}`, res.status, retriable, code);
    }
    return json;
  }
}

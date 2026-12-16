import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { INBOUND_JOB_OPTS, InboundJob, QUEUES } from '../queues/queues';
import { WhatsAppAccountsService } from './whatsapp-accounts.service';
import { InboundMessageSchema, NormalizedEvent, StatusSchema, WebhookPayloadSchema } from './whatsapp.types';

export interface IngestResult {
  accepted: number;
  duplicates: number;
  ignored: number;
}

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: WhatsAppAccountsService,
    @InjectQueue(QUEUES.inbound) private readonly inboundQueue: Queue<InboundJob>,
  ) {}

  async verifySubscription(mode?: string, token?: string, challenge?: string): Promise<string | null> {
    if (mode !== 'subscribe' || !token || !challenge) return null;
    const account = await this.prisma.whatsAppAccount.findFirst({ where: { verifyToken: token, active: true } });
    return account ? challenge : null;
  }

  /**
   * 1) Valida estructura. 2) Verifica firma HMAC con el app secret de cada número implicado.
   * 3) Normaliza y registra cada evento con clave de idempotencia. 4) Encola. Meta recibe 200 rápido.
   */
  async ingest(rawBody: Buffer | undefined, signature: string | undefined): Promise<IngestResult> {
    if (!rawBody) throw new UnauthorizedException('Cuerpo vacío');
    let json: unknown;
    try {
      json = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new UnauthorizedException('JSON inválido');
    }
    const parsed = WebhookPayloadSchema.safeParse(json);
    if (!parsed.success) {
      // Firma no verificable sin estructura válida: se rechaza.
      throw new UnauthorizedException('Payload no reconocido');
    }

    const phoneIds = new Set<string>();
    for (const entry of parsed.data.entry) for (const change of entry.changes) phoneIds.add(change.value.metadata.phone_number_id);

    const accounts = new Map<string, Awaited<ReturnType<WhatsAppAccountsService['findByPhoneNumberId']>>>();
    for (const id of phoneIds) {
      const account = await this.accounts.findByPhoneNumberId(id);
      if (!account || !account.active) continue;
      if (!CryptoService.verifyMetaSignature(rawBody, signature, this.accounts.appSecret(account))) {
        this.logger.warn(`Firma inválida para phone_number_id=${id}`);
        throw new UnauthorizedException('Firma inválida');
      }
      accounts.set(id, account);
    }
    if (accounts.size === 0) {
      // Ningún número registrado: no hay secreto con el que validar → rechazar.
      throw new UnauthorizedException('Número no registrado');
    }

    const result: IngestResult = { accepted: 0, duplicates: 0, ignored: 0 };
    for (const entry of parsed.data.entry) {
      for (const change of entry.changes) {
        const phoneNumberId = change.value.metadata.phone_number_id;
        const account = accounts.get(phoneNumberId);
        if (!account || change.field !== 'messages') {
          result.ignored++;
          continue;
        }
        const names = new Map((change.value.contacts ?? []).map((c) => [c.wa_id, c.profile?.name]));
        for (const raw of change.value.messages ?? []) {
          const msg = InboundMessageSchema.safeParse(raw);
          if (!msg.success) {
            result.ignored++;
            continue;
          }
          const event: NormalizedEvent = { kind: 'message', phoneNumberId, contactName: names.get(msg.data.from), message: msg.data };
          await this.record(`wa:msg:${msg.data.id}`, account.tenantId, event, result);
        }
        for (const raw of change.value.statuses ?? []) {
          const st = StatusSchema.safeParse(raw);
          if (!st.success) {
            result.ignored++;
            continue;
          }
          const event: NormalizedEvent = { kind: 'status', phoneNumberId, status: st.data };
          await this.record(`wa:status:${st.data.id}:${st.data.status}`, account.tenantId, event, result);
        }
      }
    }
    return result;
  }

  private async record(dedupeKey: string, tenantId: string, event: NormalizedEvent, result: IngestResult) {
    try {
      const row = await this.prisma.webhookEvent.create({
        data: { provider: 'whatsapp', dedupeKey, tenantId, payload: event as unknown as Prisma.InputJsonValue },
      });
      await this.inboundQueue.add('event', { webhookEventId: row.id }, { ...INBOUND_JOB_OPTS, jobId: row.id });
      result.accepted++;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        result.duplicates++; // Meta reintenta webhooks: ya lo teníamos.
        return;
      }
      throw err;
    }
  }
}

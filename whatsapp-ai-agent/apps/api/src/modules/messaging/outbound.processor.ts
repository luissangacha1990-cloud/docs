import { Logger } from '@nestjs/common';
import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Prisma } from '@prisma/client';
import { Job, Queue, UnrecoverableError } from 'bullmq';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DeadLetterJob, OutboundJob, QUEUES } from '../queues/queues';
import { WhatsAppGateway } from '../whatsapp/whatsapp.gateway';
import { WhatsAppAccountsService } from '../whatsapp/whatsapp-accounts.service';
import { WhatsAppApiError } from '../whatsapp/whatsapp.types';
import { FileStorage } from '../storage/file-storage';

// Limitador por proceso; Meta permite ~80 msg/s por número en Cloud API.
@Processor(QUEUES.outbound, { concurrency: 10, limiter: { max: 40, duration: 1000 } })
export class OutboundProcessor extends WorkerHost {
  private readonly logger = new Logger(OutboundProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: WhatsAppGateway,
    private readonly accounts: WhatsAppAccountsService,
    private readonly storage: FileStorage,
    @InjectQueue(QUEUES.deadLetter) private readonly dlq: Queue<DeadLetterJob>,
  ) {
    super();
  }

  async process(job: Job<OutboundJob>): Promise<void> {
    const message = await this.prisma.message.findUnique({
      where: { id: job.data.messageId },
      include: { conversation: { include: { contact: true, whatsappAccount: true } } },
    });
    if (!message) throw new UnrecoverableError('Mensaje inexistente');
    // Ya aceptado por Meta (idempotencia ante reintentos): nunca reenviar.
    if (message.waMessageId || message.status === 'sent') return;

    const { contact, whatsappAccount } = message.conversation;
    if (message.conversation.isSandbox || !whatsappAccount) {
      // Simulador del panel: el mensaje se muestra en el panel y NUNCA se envía a WhatsApp.
      await this.prisma.message.update({ where: { id: message.id }, data: { status: 'sent', error: null } });
      return;
    }
    const creds = this.accounts.credentials(whatsappAccount);
    let waId: string;
    try {
      if (message.type === 'template') {
        const t = (message.metadata as { template: { name: string; language: string; components: unknown[] } }).template;
        waId = await this.gateway.sendTemplate(creds, contact.waId, t.name, t.language, t.components);
      } else if (message.type === 'audio' || message.type === 'document') {
        const meta = message.metadata as { storageKey: string; filename: string; caption: string | null };
        let mediaId = message.mediaId;
        if (!mediaId) {
          // Se sube una vez; si el envío falla después, el reintento reutiliza el media id.
          let data: Buffer;
          try {
            data = await this.storage.get(meta.storageKey);
          } catch {
            throw new WhatsAppApiError('El archivo ya no está en el almacenamiento', 404, false);
          }
          mediaId = await this.gateway.uploadMedia(creds, data, message.mediaMime ?? 'application/octet-stream', meta.filename);
          await this.prisma.message.update({ where: { id: message.id }, data: { mediaId } });
        }
        waId = await this.gateway.sendMedia(creds, contact.waId, {
          kind: message.type,
          mediaId,
          filename: meta.filename,
          caption: meta.caption ?? undefined,
        });
      } else {
        waId = await this.gateway.sendText(creds, contact.waId, message.text ?? '');
      }
    } catch (err) {
      if (err instanceof WhatsAppApiError && !err.retriable) {
        await this.prisma.message.update({ where: { id: message.id }, data: { status: 'failed', error: err.message } });
        throw new UnrecoverableError(err.message);
      }
      await this.prisma.message.update({ where: { id: message.id }, data: { error: (err as Error).message } });
      throw err;
    }
    await this.recordSent(message.id, waId);
  }

  /**
   * Meta ya aceptó el mensaje: un fallo al registrarlo NO debe provocar un reenvío (el cliente
   * lo recibiría duplicado). Se reintenta el registro y, si no se puede, el job termina sin reintentar.
   */
  private async recordSent(messageId: string, waId: string): Promise<void> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.prisma.message.update({ where: { id: messageId }, data: { waMessageId: waId, status: 'sent', error: null } });
        return;
      } catch (err) {
        lastErr = err;
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') break; // id duplicado: no se arregla reintentando
        await new Promise((r) => setTimeout(r, 200 * 2 ** attempt));
      }
    }
    const note = `Aceptado por Meta (${waId}) pero no se pudo registrar: ${(lastErr as Error).message.split('\n').at(-1)}`;
    this.logger.error(`Mensaje ${messageId}: ${note}`);
    await this.prisma.message.update({ where: { id: messageId }, data: { status: 'sent', error: note.slice(0, 1000) } }).catch(() => undefined);
    throw new UnrecoverableError(note);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<OutboundJob> | undefined, err: Error) {
    if (!job) return;
    const final = err instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
    if (!final) return;
    this.logger.error(`Envío definitivo fallido ${job.data.messageId}: ${err.message}`);
    // No pisar un mensaje que Meta ya aceptó (ver recordSent).
    await this.prisma.message.updateMany({ where: { id: job.data.messageId, status: { not: 'sent' } }, data: { status: 'failed', error: err.message } });
    await this.dlq.add('outbound', { queue: QUEUES.outbound, jobId: job.id, reason: err.message, data: job.data });
  }
}

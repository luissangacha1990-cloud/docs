import { Logger } from '@nestjs/common';
import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue, UnrecoverableError } from 'bullmq';
import { loadEnv } from '../../config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AgentJob, DeadLetterJob, InboundJob, QUEUES } from '../queues/queues';
import { WhatsAppAccountsService } from '../whatsapp/whatsapp-accounts.service';
import { WhatsAppGateway } from '../whatsapp/whatsapp.gateway';
import { NormalizedEvent } from '../whatsapp/whatsapp.types';
import { TranscriptionProvider } from '../media/transcription.provider';
import { AutomationsService } from '../automations/automations.service';
import { ConversationsService } from './conversations.service';

const STATUS_RANK: Record<string, number> = { queued: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

@Processor(QUEUES.inbound, { concurrency: 10 })
export class InboundProcessor extends WorkerHost {
  private readonly logger = new Logger(InboundProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: WhatsAppAccountsService,
    private readonly gateway: WhatsAppGateway,
    private readonly conversations: ConversationsService,
    private readonly transcription: TranscriptionProvider,
    private readonly automations: AutomationsService,
    @InjectQueue(QUEUES.agent) private readonly agentQueue: Queue<AgentJob>,
    @InjectQueue(QUEUES.deadLetter) private readonly dlq: Queue<DeadLetterJob>,
  ) {
    super();
  }

  async process(job: Job<InboundJob>): Promise<void> {
    const event = await this.prisma.webhookEvent.findUnique({ where: { id: job.data.webhookEventId } });
    if (!event) throw new UnrecoverableError('Evento inexistente');
    if (event.status === 'processed') return;
    await this.prisma.webhookEvent.update({ where: { id: event.id }, data: { attempts: { increment: 1 } } });

    const payload = event.payload as unknown as NormalizedEvent;
    if (payload.kind === 'status') await this.handleStatus(payload);
    else await this.handleMessage(payload);

    await this.prisma.webhookEvent.update({ where: { id: event.id }, data: { status: 'processed', processedAt: new Date(), error: null } });
  }

  private async handleStatus(event: Extract<NormalizedEvent, { kind: 'status' }>) {
    const message = await this.prisma.message.findUnique({ where: { waMessageId: event.status.id } });
    if (!message) return; // estado de un mensaje que no originamos nosotros
    // Los estados pueden llegar desordenados: no retroceder (read → delivered).
    if ((STATUS_RANK[event.status.status] ?? -1) <= (STATUS_RANK[message.status] ?? -1)) return;
    const error = event.status.errors?.map((e) => `${e.code}: ${e.title ?? e.message ?? ''}`).join('; ');
    await this.prisma.message.update({ where: { id: message.id }, data: { status: event.status.status, ...(error ? { error } : {}) } });
  }

  private async handleMessage(event: Extract<NormalizedEvent, { kind: 'message' }>) {
    const account = await this.accounts.findByPhoneNumberId(event.phoneNumberId);
    if (!account) throw new UnrecoverableError(`Cuenta ${event.phoneNumberId} no encontrada`);

    const result = await this.conversations.recordInbound(account, event.message, event.contactName);
    if (result.duplicate) return;
    const { message, conversation, contact, isNewConversation } = result;
    const creds = this.accounts.credentials(account);

    // Confirmación de lectura: no crítica.
    this.gateway.markRead(creds, event.message.id).catch((e) => this.logger.warn(`markRead: ${(e as Error).message}`));

    if (message.type === 'audio' && message.mediaId) {
      let text: string | null = null;
      let note = 'transcription_disabled';
      if (this.transcription.enabled) {
        try {
          const media = await this.gateway.downloadMedia(creds, message.mediaId);
          text = await this.transcription.transcribe(media.data, media.mimeType);
          note = 'transcribed';
        } catch (err) {
          note = 'transcription_failed';
          this.logger.warn(`Transcripción falló: ${(err as Error).message}`);
        }
      }
      await this.prisma.message.update({ where: { id: message.id }, data: { text, metadata: { ...((message.metadata as object | null) ?? {}), audio: note } } });
    }

    const ctx = { tenantId: account.tenantId, contactId: contact.id, conversationId: conversation.id, text: message.text };
    let pausedByAutomation = false;
    if (isNewConversation) pausedByAutomation ||= (await this.automations.fire('conversation.created', ctx)).pausedAi;
    pausedByAutomation ||= (await this.automations.fire('message.inbound', ctx)).pausedAi;

    if (conversation.aiPaused || conversation.status === 'HANDOFF' || pausedByAutomation) return;
    await this.scheduleAgent(account.tenantId, conversation.id);
  }

  /**
   * Agrupa ráfagas de mensajes: un solo job retrasado por conversación. El agente lee todos
   * los mensajes pendientes al ejecutarse, y se re-encola si llegan más mientras trabaja.
   */
  async scheduleAgent(tenantId: string, conversationId: string) {
    await this.agentQueue.add(
      'run',
      { tenantId, conversationId },
      { jobId: `agent-${conversationId}`, delay: loadEnv().AI_DEBOUNCE_MS, removeOnComplete: true, removeOnFail: 1000, attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<InboundJob> | undefined, err: Error) {
    if (!job) return;
    const final = err instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
    await this.prisma.webhookEvent.updateMany({ where: { id: job.data.webhookEventId }, data: { status: final ? 'failed' : 'received', error: err.message } });
    if (final) await this.dlq.add('inbound', { queue: QUEUES.inbound, jobId: job.id, reason: err.message, data: job.data });
  }
}

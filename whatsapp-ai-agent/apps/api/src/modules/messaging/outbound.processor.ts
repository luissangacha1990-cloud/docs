import { Logger } from '@nestjs/common';
import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue, UnrecoverableError } from 'bullmq';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DeadLetterJob, OutboundJob, QUEUES } from '../queues/queues';
import { WhatsAppGateway } from '../whatsapp/whatsapp.gateway';
import { WhatsAppAccountsService } from '../whatsapp/whatsapp-accounts.service';
import { WhatsAppApiError } from '../whatsapp/whatsapp.types';

// Limitador por proceso; Meta permite ~80 msg/s por número en Cloud API.
@Processor(QUEUES.outbound, { concurrency: 10, limiter: { max: 40, duration: 1000 } })
export class OutboundProcessor extends WorkerHost {
  private readonly logger = new Logger(OutboundProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: WhatsAppGateway,
    private readonly accounts: WhatsAppAccountsService,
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
    if (message.waMessageId) return; // ya enviado (idempotencia ante reintentos)

    const { contact, whatsappAccount } = message.conversation;
    const creds = this.accounts.credentials(whatsappAccount);
    try {
      let waId: string;
      if (message.type === 'template') {
        const t = (message.metadata as { template: { name: string; language: string; components: unknown[] } }).template;
        waId = await this.gateway.sendTemplate(creds, contact.waId, t.name, t.language, t.components);
      } else {
        waId = await this.gateway.sendText(creds, contact.waId, message.text ?? '');
      }
      await this.prisma.message.update({ where: { id: message.id }, data: { waMessageId: waId, status: 'sent', error: null } });
    } catch (err) {
      if (err instanceof WhatsAppApiError && !err.retriable) {
        await this.prisma.message.update({ where: { id: message.id }, data: { status: 'failed', error: err.message } });
        throw new UnrecoverableError(err.message);
      }
      await this.prisma.message.update({ where: { id: message.id }, data: { error: (err as Error).message } });
      throw err;
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<OutboundJob> | undefined, err: Error) {
    if (!job) return;
    const final = err instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
    if (!final) return;
    this.logger.error(`Envío definitivo fallido ${job.data.messageId}: ${err.message}`);
    await this.prisma.message.updateMany({ where: { id: job.data.messageId }, data: { status: 'failed', error: err.message } });
    await this.dlq.add('outbound', { queue: QUEUES.outbound, jobId: job.id, reason: err.message, data: job.data });
  }
}

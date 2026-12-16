import { Inject, Logger } from '@nestjs/common';
import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import type IORedis from 'ioredis';
import { randomUUID } from 'crypto';
import { loadEnv } from '../../config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { REDIS } from '../../common/redis/redis.module';
import { AgentJob, DeadLetterJob, QUEUES } from '../queues/queues';
import { AgentOrchestrator } from './agent.orchestrator';

const LOCK_TTL_MS = 180_000;

@Processor(QUEUES.agent, { concurrency: 5 })
export class AgentProcessor extends WorkerHost {
  private readonly logger = new Logger(AgentProcessor.name);

  constructor(
    private readonly orchestrator: AgentOrchestrator,
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: IORedis,
    @InjectQueue(QUEUES.agent) private readonly agentQueue: Queue<AgentJob>,
    @InjectQueue(QUEUES.deadLetter) private readonly dlq: Queue<DeadLetterJob>,
  ) {
    super();
  }

  async process(job: Job<AgentJob>) {
    const { conversationId, tenantId } = job.data;
    const lockKey = `lock:agent:${conversationId}`;
    const token = randomUUID();
    // Un solo agente por conversación a la vez (concurrencia entre workers).
    const acquired = await this.redis.set(lockKey, token, 'PX', LOCK_TTL_MS, 'NX');
    if (!acquired) {
      await this.requeue(tenantId, conversationId, 3000);
      return { status: 'locked' };
    }
    const startedAt = new Date();
    try {
      const result = await this.orchestrator.run(tenantId, conversationId);
      this.logger.log(`Agente ${conversationId}: ${result.status} (${result.iterations} iter, tools=${result.toolCalls.join(',') || '-'})`);
      return result;
    } finally {
      // Liberación segura: solo si el lock sigue siendo nuestro.
      await this.redis.eval("if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", 1, lockKey, token);
      // Mensajes llegados mientras el agente trabajaba → otra pasada.
      const newer = await this.prisma.message.count({ where: { conversationId, direction: 'INBOUND', createdAt: { gt: startedAt } } });
      if (newer > 0) await this.requeue(tenantId, conversationId, loadEnv().AI_DEBOUNCE_MS);
    }
  }

  private requeue(tenantId: string, conversationId: string, delay: number) {
    return this.agentQueue.add('run', { tenantId, conversationId }, { jobId: `agent-${conversationId}-${Date.now()}`, delay, removeOnComplete: true, removeOnFail: 1000, attempts: 3, backoff: { type: 'exponential', delay: 5000 } });
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<AgentJob> | undefined, err: Error) {
    if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return;
    this.logger.error(`Agente falló definitivamente en ${job.data.conversationId}: ${err.message}`);
    await this.dlq.add('agent', { queue: QUEUES.agent, jobId: job.id, reason: err.message, data: job.data });
    // Fallo de IA: la conversación pasa a una persona para no dejar al cliente sin respuesta.
    await this.prisma.conversation.updateMany({
      where: { id: job.data.conversationId, tenantId: job.data.tenantId },
      data: { status: 'HANDOFF', aiPaused: true, handoffReason: `ai_error: ${err.message.slice(0, 200)}` },
    });
  }
}

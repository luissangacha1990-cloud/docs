import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { loadEnv } from '../../config/env';
import { AgentJob, QUEUES } from '../queues/queues';

/**
 * Programa una ejecución del agente para una conversación. Agrupa ráfagas: un solo job retrasado
 * por conversación; el agente lee todos los mensajes pendientes al ejecutarse y se re-encola si
 * llegan más mientras trabaja. Lo usan el procesador de WhatsApp y el simulador del panel.
 */
@Injectable()
export class AgentScheduler {
  constructor(@InjectQueue(QUEUES.agent) private readonly agentQueue: Queue<AgentJob>) {}

  async schedule(tenantId: string, conversationId: string): Promise<void> {
    await this.agentQueue.add(
      'run',
      { tenantId, conversationId },
      { jobId: `agent-${conversationId}`, delay: loadEnv().AI_DEBOUNCE_MS, removeOnComplete: true, removeOnFail: 1000, attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );
  }
}

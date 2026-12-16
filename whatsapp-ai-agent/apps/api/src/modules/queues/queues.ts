/** Nombres de colas y forma de los jobs. Un único lugar para evitar strings sueltos. */
export const QUEUES = {
  inbound: 'wa-inbound',
  agent: 'ai-agent',
  outbound: 'wa-outbound',
  deadLetter: 'dead-letter',
} as const;

export interface InboundJob {
  webhookEventId: string;
}

export interface AgentJob {
  conversationId: string;
  tenantId: string;
}

export interface OutboundJob {
  messageId: string;
}

export interface DeadLetterJob {
  queue: string;
  jobId?: string;
  reason: string;
  data: unknown;
}

export const OUTBOUND_JOB_OPTS = {
  attempts: 6,
  backoff: { type: 'exponential' as const, delay: 2000 },
  removeOnComplete: 1000,
  removeOnFail: 5000,
};

export const INBOUND_JOB_OPTS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 1000 },
  removeOnComplete: 1000,
  removeOnFail: 5000,
};

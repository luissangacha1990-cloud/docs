import { Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { loadEnv } from '../../config/env';

export type LlmRequest = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type LlmResponse = Anthropic.Beta.Messages.BetaMessage;

/** Puerto hacia el modelo. La implementación real usa la Anthropic API; las pruebas usan un doble. */
export abstract class LlmClient {
  abstract readonly enabled: boolean;
  abstract create(request: LlmRequest): Promise<LlmResponse>;
}

@Injectable()
export class AnthropicLlmClient extends LlmClient {
  private readonly client?: Anthropic;
  readonly enabled: boolean;

  constructor() {
    super();
    const key = loadEnv().ANTHROPIC_API_KEY;
    this.enabled = Boolean(key);
    // El SDK reintenta 429/5xx con backoff (maxRetries). Timeout acotado para chat.
    this.client = key ? new Anthropic({ apiKey: key, maxRetries: 3, timeout: 120_000 }) : undefined;
  }

  async create(request: LlmRequest): Promise<LlmResponse> {
    if (!this.client) throw new Error('ANTHROPIC_API_KEY no configurada: el agente de IA está deshabilitado');
    return this.client.beta.messages.create(request);
  }
}

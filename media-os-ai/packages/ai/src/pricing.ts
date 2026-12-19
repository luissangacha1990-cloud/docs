/**
 * Precios oficiales por millón de tokens (USD) de la API de Claude, tarifa estándar
 * de primera parte (fuente: documentación oficial de Anthropic, consultada en 2026-12).
 * Revisa estos valores si cambian los precios: el control de presupuesto depende de ellos.
 */
export interface ModelPricing {
  id: string;
  label: string;
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
}

export const AI_MODELS = {
  "claude-opus-5-5": { id: "claude-opus-5-5", label: "Claude Opus 5.5", inputPerMTok: 4, outputPerMTok: 20, cacheReadPerMTok: 0.2 },
  "claude-sonnet-5-5": { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", inputPerMTok: 2, outputPerMTok: 10, cacheReadPerMTok: 0.1 },
  // Haiku 5.5: precio para prompts de hasta 100K tokens (los nuestros son mucho menores).
  "claude-haiku-5-5": { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", inputPerMTok: 0.1, outputPerMTok: 0.5, cacheReadPerMTok: 0.01 },
} as const satisfies Record<string, ModelPricing>;

export type AiModelId = keyof typeof AI_MODELS;
export const DEFAULT_AI_MODEL: AiModelId = "claude-opus-5-5";

export function isAiModelId(value: string | undefined): value is AiModelId {
  return value !== undefined && Object.hasOwn(AI_MODELS, value);
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/**
 * Costo de una respuesta. Las escrituras de caché se cobran a 1,25× la entrada.
 * Si el modelo que respondió no está en la tabla (p. ej. un modelo de respaldo),
 * se usa el precio del modelo solicitado y se marca como aproximado.
 */
export function costUsd(model: string, usage: TokenUsage, requested: AiModelId): { usd: number; approximate: boolean } {
  const known = isAiModelId(model);
  const p: ModelPricing = AI_MODELS[known ? model : requested];
  const usd =
    (usage.inputTokens * p.inputPerMTok +
      usage.cacheWriteTokens * p.inputPerMTok * 1.25 +
      usage.cacheReadTokens * p.cacheReadPerMTok +
      usage.outputTokens * p.outputPerMTok) /
    1_000_000;
  return { usd: Math.round(usd * 1e6) / 1e6, approximate: !known };
}

/**
 * Precios por millón de tokens (USD) de la API de Anthropic, tomados de la documentación
 * vigente a 2026-11. Actualizar aquí si cambian. Modelos desconocidos → coste 0 y se marca.
 * La escritura de caché (TTL 5 min) se factura a 1.25x el precio de entrada.
 */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
};

export interface UsageLike {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

export function estimateCostMicroUsd(model: string, usage: UsageLike): { micro: number; known: boolean } {
  const p = PRICES[model];
  if (!p) return { micro: 0, known: false };
  const read = usage.cache_read_input_tokens ?? 0;
  const write = usage.cache_creation_input_tokens ?? 0;
  const usd =
    (usage.input_tokens * p.input + usage.output_tokens * p.output + read * p.cacheRead + write * p.input * 1.25) / 1_000_000;
  return { micro: Math.round(usd * 1_000_000), known: true };
}

/** Modelos que aceptan fallbacks del lado del servidor ante una negativa (stop_reason=refusal). */
export const SERVER_FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-2', 'claude-fable-5-1', 'claude-sonnet-5-5']);

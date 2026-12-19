import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { costUsd, DEFAULT_AI_MODEL, isAiModelId, type AiModelId, type TokenUsage } from "./pricing";

export interface GenerateOptions<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** Salida de ejemplo que usa el proveedor de demostración (siempre etiquetada). */
  demo: () => T;
}

export interface AiResult<T> {
  output: T;
  provider: "anthropic" | "demo";
  model: string;
  usage: TokenUsage;
  costUsd: number;
  costApproximate: boolean;
  latencyMs: number;
  /** true = datos de demostración, no generados por un modelo real. */
  demo: boolean;
  /** Modelo de respaldo que respondió si el principal declinó. */
  fallbackModel: string | null;
}

export interface AiProvider {
  readonly name: "anthropic" | "demo";
  readonly model: string;
  generate<T>(opts: GenerateOptions<T>): Promise<AiResult<T>>;
}

/** Error mostrable al usuario (en español, sin detalles internos). */
export class AiError extends Error {
  constructor(
    message: string,
    readonly code: "auth" | "rate_limit" | "refusal" | "invalid_output" | "truncated" | "unavailable" | "bad_request",
  ) {
    super(message);
    this.name = "AiError";
  }
}

const ZERO: TokenUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

export class DemoProvider implements AiProvider {
  readonly name = "demo" as const;
  readonly model = "demo";
  async generate<T>(opts: GenerateOptions<T>): Promise<AiResult<T>> {
    const output = opts.schema.parse(opts.demo());
    return { output, provider: "demo", model: "demo", usage: ZERO, costUsd: 0, costApproximate: false, latencyMs: 0, demo: true, fallbackModel: null };
  }
}

export class AnthropicProvider implements AiProvider {
  readonly name = "anthropic" as const;
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: AiModelId = DEFAULT_AI_MODEL,
    /** Sólo para pruebas: sustituye la llamada HTTP. */
    fetchImpl?: typeof fetch,
  ) {
    this.client = new Anthropic({ apiKey, maxRetries: fetchImpl ? 0 : 2, timeout: 120_000, fetch: fetchImpl });
  }

  async generate<T>(opts: GenerateOptions<T>): Promise<AiResult<T>> {
    const started = Date.now();
    let response;
    try {
      response = await this.client.beta.messages.parse({
        model: this.model,
        max_tokens: 16000,
        // Si el modelo declina por política, la API reintenta con su respaldo por defecto.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        thinking: { type: "adaptive" },
        output_config: { effort: "medium", format: betaZodOutputFormat(opts.schema) },
        system: opts.system,
        messages: [{ role: "user", content: opts.prompt }],
      });
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
        throw new AiError("La clave de la API de IA no es válida o no tiene permisos.", "auth");
      }
      if (error instanceof Anthropic.RateLimitError) {
        throw new AiError("El proveedor de IA está limitando las peticiones. Inténtalo en unos minutos.", "rate_limit");
      }
      if (error instanceof Anthropic.BadRequestError) {
        throw new AiError("El proveedor de IA rechazó la petición.", "bad_request");
      }
      if (error instanceof Anthropic.APIConnectionError || error instanceof Anthropic.APIError) {
        throw new AiError("No se pudo contactar con el proveedor de IA.", "unavailable");
      }
      throw error;
    }

    const u = response.usage;
    const usage: TokenUsage = {
      inputTokens: u.input_tokens ?? 0,
      outputTokens: u.output_tokens ?? 0,
      cacheReadTokens: u.cache_read_input_tokens ?? 0,
      cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    };
    const cost = costUsd(response.model, usage, this.model);
    const base = {
      provider: "anthropic" as const,
      model: response.model,
      usage,
      costUsd: cost.usd,
      costApproximate: cost.approximate,
      latencyMs: Date.now() - started,
      demo: false,
      fallbackModel: response.model !== this.model ? response.model : null,
    };

    if (response.stop_reason === "refusal") {
      throw Object.assign(new AiError("La IA declinó generar este contenido. Revisa el contexto.", "refusal"), { result: base });
    }
    if (response.stop_reason === "max_tokens") {
      throw Object.assign(new AiError("La respuesta de la IA quedó incompleta.", "truncated"), { result: base });
    }
    if (response.parsed_output == null) {
      throw Object.assign(new AiError("La IA devolvió un formato inesperado.", "invalid_output"), { result: base });
    }
    return { ...base, output: response.parsed_output as T };
  }
}

/**
 * Elige el proveedor según el entorno del servidor:
 * - ANTHROPIC_API_KEY definido → Anthropic (modelo AI_MODEL o el predeterminado).
 * - Sin clave → proveedor de demostración (resultados etiquetados como [DEMO]).
 */
export function providerFromEnv(env: Record<string, string | undefined> = process.env): AiProvider {
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (!key) return new DemoProvider();
  const model = env.AI_MODEL?.trim();
  return new AnthropicProvider(key, isAiModelId(model) ? model : DEFAULT_AI_MODEL);
}

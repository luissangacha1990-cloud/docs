import "server-only";
import { AiError, providerFromEnv, type AiProvider, type AiResult, type BrandContext } from "@media-os/ai";
import type { Audience, Language } from "@media-os/core";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface AiUsage {
  budget_usd: number;
  spent_usd: number;
  generations: number;
}

/** Proveedor configurado en el servidor (la clave nunca llega al navegador). */
export function getAiProvider(): AiProvider {
  return providerFromEnv(process.env);
}

export async function getAiUsage(supabase: Supabase, orgId: string): Promise<AiUsage> {
  const { data, error } = await supabase.rpc("ai_usage", { p_org: orgId });
  if (error || !data) throw new Error(`No se pudo leer el consumo de IA: ${error?.message ?? "sin datos"}`);
  const u = data as Record<string, unknown>;
  return { budget_usd: Number(u.budget_usd ?? 0), spent_usd: Number(u.spent_usd ?? 0), generations: Number(u.generations ?? 0) };
}

/** Bloquea la generación si la IA está desactivada (presupuesto 0) o agotada. */
export async function assertBudget(supabase: Supabase, orgId: string, provider: AiProvider): Promise<string | null> {
  if (provider.name === "demo") return null;
  const usage = await getAiUsage(supabase, orgId);
  if (usage.budget_usd <= 0) return "La IA está desactivada: el presupuesto mensual es 0 USD.";
  if (usage.spent_usd >= usage.budget_usd) {
    return `Presupuesto de IA agotado (${usage.spent_usd.toFixed(2)} de ${usage.budget_usd.toFixed(2)} USD este mes).`;
  }
  return null;
}

export async function loadBrandContext(supabase: Supabase, brandId: string): Promise<(BrandContext & { id: string }) | null> {
  const { data, error } = await supabase
    .from("brands")
    .select(
      "id, name, audience, category, description, languages, profile:brand_profiles (tone_of_voice, target_audience, editorial_style, visual_identity, topics, keywords, restrictions, default_ctas, default_hashtags)",
    )
    .eq("id", brandId)
    .maybeSingle();
  if (error || !data) return null;
  const profile = (Array.isArray(data.profile) ? data.profile[0] : data.profile) as BrandContext["profile"] | null;
  return {
    id: data.id as string,
    name: data.name as string,
    audience: data.audience as Audience,
    category: (data.category as string | null) ?? null,
    description: (data.description as string | null) ?? null,
    languages: data.languages as Language[],
    profile: profile ?? {
      tone_of_voice: null,
      target_audience: null,
      editorial_style: null,
      visual_identity: null,
      topics: [],
      keywords: [],
      restrictions: [],
      default_ctas: [],
      default_hashtags: [],
    },
  };
}

type Partial0 = Pick<AiResult<unknown>, "provider" | "model" | "usage" | "costUsd" | "latencyMs">;

/** Registra la generación (también las fallidas que consumieron tokens). */
export async function recordGeneration(
  supabase: Supabase,
  row: {
    orgId: string;
    brandId: string;
    userId: string;
    task: "pack" | "translation" | "shorts";
    language: Language | null;
    input: Record<string, unknown>;
    result: Partial0 | null;
    output?: unknown;
    error?: string;
  },
): Promise<string | null> {
  const r = row.result;
  const { data, error } = await supabase
    .from("ai_generations")
    .insert({
      organization_id: row.orgId,
      brand_id: row.brandId,
      provider: r?.provider ?? "anthropic",
      model: r?.model ?? "desconocido",
      task: row.task,
      language: row.language,
      status: row.error ? "failed" : "succeeded",
      input: row.input,
      output: row.output ?? null,
      input_tokens: r?.usage.inputTokens ?? 0,
      output_tokens: r?.usage.outputTokens ?? 0,
      cost_usd: r?.costUsd ?? 0,
      latency_ms: r?.latencyMs ?? null,
      error: row.error ?? null,
      created_by: row.userId,
    })
    .select("id")
    .single();
  if (error) {
    console.error("ai_generations insert", error);
    return null;
  }
  return data.id as string;
}

/** Mensaje para el usuario y, si lo hubo, el costo de la llamada fallida. */
export function describeAiError(error: unknown): { message: string; result: Partial0 | null } {
  if (error instanceof AiError) {
    const result = (error as AiError & { result?: Partial0 }).result ?? null;
    return { message: error.message, result };
  }
  console.error("AI error", error);
  return { message: "No se pudo generar el contenido. Inténtalo de nuevo.", result: null };
}

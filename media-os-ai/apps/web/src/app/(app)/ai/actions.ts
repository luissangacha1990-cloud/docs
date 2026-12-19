"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { generatePack, parseSubtitles, proposeShorts, translate, type Pack, type ShortSegment } from "@media-os/ai";
import { LANGUAGES, PLATFORMS, can, updateAiBudgetSchema, type Language } from "@media-os/core";
import { assertBudget, describeAiError, getAiProvider, loadBrandContext, recordGeneration } from "@/lib/ai";
import { requireSession } from "@/lib/auth";
import { friendlyDbError, zodFieldErrors, type FormState } from "@/lib/forms";
import { MEDIA_BUCKET } from "@/lib/media";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_PERMISSION = "Tu rol no tiene permiso para usar la IA.";

interface Meta {
  demo: boolean;
  model: string;
  costUsd: number;
}

export type PackState = FormState & { pack?: Pack; warnings?: string[]; meta?: Meta };
export type TranslationState = FormState & { text?: string; notes?: string; meta?: Meta };
export type ShortsState = FormState & { segments?: ShortSegment[]; notes?: string; discarded?: number; meta?: Meta };

const packInput = z.object({
  brand_id: z.uuid("Selecciona una marca"),
  platform: z.enum(PLATFORMS, { error: "Selecciona una red" }),
  language: z.enum(LANGUAGES),
  context: z.string().trim().min(10, "Describe el contenido (mínimo 10 caracteres)").max(8000, "Máximo 8000 caracteres"),
});

export async function generatePackAction(_prev: PackState, formData: FormData): Promise<PackState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "ai.generate")) return { ok: false, message: NO_PERMISSION };
  const parsed = packInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  const input = parsed.data;

  const supabase = await createSupabaseServerClient();
  const brand = await loadBrandContext(supabase, input.brand_id);
  if (!brand) return { ok: false, message: "Marca no encontrada." };
  const provider = getAiProvider();
  const blocked = await assertBudget(supabase, ctx.organization.id, provider);
  if (blocked) return { ok: false, message: blocked };

  const base = { orgId: ctx.organization.id, brandId: brand.id, userId: ctx.userId, task: "pack" as const, language: input.language, input };
  try {
    const result = await generatePack(provider, brand, input);
    await recordGeneration(supabase, { ...base, result, output: { ...result.output, warnings: result.warnings, demo: result.demo } });
    revalidatePath("/ai");
    return {
      ok: true,
      pack: result.output,
      warnings: result.warnings,
      meta: { demo: result.demo, model: result.model, costUsd: result.costUsd },
    };
  } catch (error) {
    const { message, result } = describeAiError(error);
    await recordGeneration(supabase, { ...base, result, error: message });
    revalidatePath("/ai");
    return { ok: false, message };
  }
}

const translationInput = z.object({
  brand_id: z.uuid("Selecciona una marca"),
  target: z.enum(LANGUAGES),
  text: z.string().trim().min(1, "Escribe el texto").max(8000, "Máximo 8000 caracteres"),
});

export async function translateAction(_prev: TranslationState, formData: FormData): Promise<TranslationState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "ai.generate")) return { ok: false, message: NO_PERMISSION };
  const parsed = translationInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  const input = parsed.data;

  const supabase = await createSupabaseServerClient();
  const brand = await loadBrandContext(supabase, input.brand_id);
  if (!brand) return { ok: false, message: "Marca no encontrada." };
  const provider = getAiProvider();
  const blocked = await assertBudget(supabase, ctx.organization.id, provider);
  if (blocked) return { ok: false, message: blocked };

  const base = { orgId: ctx.organization.id, brandId: brand.id, userId: ctx.userId, task: "translation" as const, language: input.target as Language, input };
  try {
    const result = await translate(provider, brand, input.text, input.target);
    await recordGeneration(supabase, { ...base, result, output: { ...result.output, demo: result.demo } });
    revalidatePath("/ai");
    return { ok: true, text: result.output.text, notes: result.output.notes, meta: { demo: result.demo, model: result.model, costUsd: result.costUsd } };
  } catch (error) {
    const { message, result } = describeAiError(error);
    await recordGeneration(supabase, { ...base, result, error: message });
    revalidatePath("/ai");
    return { ok: false, message };
  }
}

export async function updateAiBudget(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "organization.update")) return { ok: false, message: "Sólo propietario o administrador pueden cambiar el presupuesto." };
  const parsed = updateAiBudgetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("organizations").update(parsed.data).eq("id", ctx.organization.id).select("id");
  if (error) return { ok: false, message: friendlyDbError(error) };
  if (!data?.length) return { ok: false, message: "No se pudo guardar." };
  revalidatePath("/ai");
  return { ok: true, message: "Presupuesto guardado." };
}

const shortsInput = z.object({
  subtitle_asset_id: z.uuid("Selecciona un archivo de subtítulos"),
  max_segments: z.coerce.number().int().min(1).max(10),
});

/** Propone fragmentos para Shorts a partir de los subtítulos del vídeo. No crea nada: el usuario aprueba cada clip. */
export async function proposeShortsAction(assetId: string, _prev: ShortsState, formData: FormData): Promise<ShortsState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "ai.generate")) return { ok: false, message: NO_PERMISSION };
  const parsed = shortsInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data: assets } = await supabase
    .from("media_assets")
    .select("id, brand_id, kind, status, title, duration_seconds, storage_path, size_bytes")
    .in("id", [assetId, parsed.data.subtitle_asset_id]);
  const video = assets?.find((a) => a.id === assetId);
  const subs = assets?.find((a) => a.id === parsed.data.subtitle_asset_id);
  if (!video || video.kind !== "video" || video.status !== "ready" || !video.duration_seconds) {
    return { ok: false, message: "El vídeo debe estar listo (analizado) para proponer Shorts." };
  }
  if (!subs || subs.kind !== "subtitle" || subs.brand_id !== video.brand_id) return { ok: false, message: "Subtítulos no válidos para este vídeo." };
  if (Number(subs.size_bytes) > 2 * 1024 * 1024) return { ok: false, message: "El archivo de subtítulos es demasiado grande (máx. 2 MB)." };

  const download = await supabase.storage.from(MEDIA_BUCKET).download(subs.storage_path as string);
  if (download.error || !download.data) return { ok: false, message: "No se pudieron leer los subtítulos." };
  const cues = parseSubtitles(await download.data.text());

  const brand = await loadBrandContext(supabase, video.brand_id as string);
  if (!brand) return { ok: false, message: "Marca no encontrada." };
  const provider = getAiProvider();
  const blocked = await assertBudget(supabase, ctx.organization.id, provider);
  if (blocked) return { ok: false, message: blocked };

  const input = { asset_id: assetId, subtitle_asset_id: subs.id, max_segments: parsed.data.max_segments, cues: cues.length };
  const base = { orgId: ctx.organization.id, brandId: brand.id, userId: ctx.userId, task: "shorts" as const, language: null, input };
  try {
    const result = await proposeShorts(provider, brand, {
      cues,
      durationSeconds: Number(video.duration_seconds),
      title: (video.title as string | null) ?? "Vídeo",
      maxSegments: parsed.data.max_segments,
    });
    await recordGeneration(supabase, { ...base, result, output: { ...result.output, discarded: result.discarded, demo: result.demo } });
    return {
      ok: true,
      segments: result.output.segments,
      notes: result.output.notes,
      discarded: result.discarded,
      meta: { demo: result.demo, model: result.model, costUsd: result.costUsd },
    };
  } catch (error) {
    const { message, result } = describeAiError(error);
    await recordGeneration(supabase, { ...base, result, error: message });
    return { ok: false, message };
  }
}

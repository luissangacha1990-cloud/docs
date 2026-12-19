import type { Language } from "@media-os/core";
import {
  buildPackPrompt,
  buildShortsPrompt,
  buildSystemPrompt,
  buildTranslationPrompt,
  PLATFORM_LIMITS,
  type BrandContext,
  type PackRequest,
} from "./prompts";
import { AiError, type AiProvider, type AiResult } from "./providers";
import { packSchema, shortsSchema, translationSchema, type Pack, type ShortSegment, type Shorts, type Translation } from "./schemas";
import { transcriptForPrompt, type Cue } from "./subtitles";

const DEMO = "[DEMO]";

function normalizeHashtag(tag: string): string | null {
  const clean = tag.trim().replace(/^#+/, "").replace(/\s+/g, "");
  return clean ? `#${clean}` : null;
}

/** Comprobaciones posteriores: límites de la red y avisos para el revisor. */
export function checkPack(pack: Pack, platform: PackRequest["platform"]): { pack: Pack; warnings: string[] } {
  const limits = PLATFORM_LIMITS[platform];
  const warnings: string[] = [];
  const hashtags = [...new Set(pack.hashtags.map(normalizeHashtag).filter((t): t is string => t !== null))];
  if (limits.title) {
    pack.titles.forEach((t, i) => {
      if (t.length > limits.title!) warnings.push(`El título ${i + 1} supera ${limits.title} caracteres (${t.length}).`);
    });
  }
  if (pack.description.length > limits.text) warnings.push(`El texto supera ${limits.text} caracteres (${pack.description.length}).`);
  if (limits.hashtags && hashtags.length > limits.hashtags) warnings.push(`Hay más de ${limits.hashtags} hashtags (${hashtags.length}).`);
  return { pack: { ...pack, hashtags }, warnings };
}

export async function generatePack(
  provider: AiProvider,
  brand: BrandContext,
  req: PackRequest,
): Promise<AiResult<Pack> & { warnings: string[] }> {
  const result = await provider.generate({
    system: buildSystemPrompt(brand),
    prompt: buildPackPrompt(req),
    schema: packSchema,
    demo: () => ({
      titles: [`${DEMO} Título de ejemplo para ${brand.name}`, `${DEMO} Segunda opción de título`, `${DEMO} Tercera opción`],
      description: `${DEMO} Texto de demostración. Configura ANTHROPIC_API_KEY en el servidor para generar textos reales con el perfil de ${brand.name}.`,
      hashtags: brand.profile.default_hashtags.length ? brand.profile.default_hashtags.slice(0, 5) : ["#Demo"],
      hook: `${DEMO} Gancho de ejemplo`,
      cta: brand.profile.default_ctas[0] ?? `${DEMO} Llamada a la acción de ejemplo`,
      seo_keywords: brand.profile.keywords.slice(0, 5),
      notes: "Resultado de demostración: no lo generó un modelo de IA.",
    }),
  });
  const { pack, warnings } = checkPack(result.output, req.platform);
  return { ...result, output: pack, warnings };
}

export async function translate(provider: AiProvider, brand: BrandContext, text: string, target: Language): Promise<AiResult<Translation>> {
  if (!text.trim()) throw new AiError("No hay texto para traducir.", "bad_request");
  return provider.generate({
    system: buildSystemPrompt(brand),
    prompt: buildTranslationPrompt(text, target),
    schema: translationSchema,
    demo: () => ({ text: `${DEMO} (${target}) ${text}`, notes: "Traducción de demostración: no la generó un modelo de IA." }),
  });
}

/**
 * Ajusta los fragmentos propuestos a la realidad del vídeo: dentro de la duración,
 * entre 5 y 180 s, sin solapes. Descarta (y cuenta) los que no cumplen.
 */
export function sanitizeSegments(segments: ShortSegment[], durationSeconds: number, maxSegments: number): { segments: ShortSegment[]; discarded: number } {
  const kept: ShortSegment[] = [];
  let discarded = 0;
  for (const s of segments) {
    const start = Math.max(0, Math.round(s.start_seconds * 10) / 10);
    const end = Math.min(durationSeconds, Math.round(s.end_seconds * 10) / 10);
    const length = end - start;
    const overlaps = kept.some((k) => start < k.end_seconds && end > k.start_seconds);
    if (!Number.isFinite(start) || !Number.isFinite(end) || length < 5 || length > 180 || overlaps || kept.length >= maxSegments) {
      discarded++;
      continue;
    }
    kept.push({ ...s, start_seconds: start, end_seconds: end });
  }
  return { segments: kept, discarded };
}

export async function proposeShorts(
  provider: AiProvider,
  brand: BrandContext,
  opts: { cues: Cue[]; durationSeconds: number; title: string; maxSegments?: number },
): Promise<AiResult<Shorts> & { discarded: number }> {
  const maxSegments = Math.min(Math.max(opts.maxSegments ?? 5, 1), 10);
  if (!opts.cues.length) throw new AiError("Los subtítulos no tienen texto con marcas de tiempo.", "bad_request");
  const { text, truncated } = transcriptForPrompt(opts.cues);
  if (truncated) {
    throw new AiError("La transcripción es demasiado larga para analizarla de una vez. Divide el vídeo o usa un archivo de subtítulos más corto.", "bad_request");
  }
  const result = await provider.generate({
    system: buildSystemPrompt(brand),
    prompt: buildShortsPrompt({ transcript: text, durationSeconds: opts.durationSeconds, maxSegments, title: opts.title }),
    schema: shortsSchema,
    demo: () => {
      const first = opts.cues[0]!;
      const end = Math.min(first.start + 30, opts.durationSeconds);
      return {
        segments: [{ start_seconds: first.start, end_seconds: end, title: `${DEMO} Fragmento de ejemplo`, hook: `${DEMO} Ejemplo`, reason: `${DEMO} Propuesta de demostración` }],
        notes: "Propuesta de demostración: no la generó un modelo de IA.",
      };
    },
  });
  const { segments, discarded } = sanitizeSegments(result.output.segments, opts.durationSeconds, maxSegments);
  return { ...result, output: { ...result.output, segments }, discarded };
}

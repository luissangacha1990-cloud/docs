import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export const MEDIA_BUCKET = "media";

/** Límite global de subida (MB → bytes). Plan Free de Supabase: 50 MB. */
export function maxUploadBytes(): number {
  const mb = Number(process.env["MEDIA_MAX_UPLOAD_MB"] ?? 50);
  return (Number.isFinite(mb) && mb > 0 ? mb : 50) * 1024 * 1024;
}

/** URLs firmadas de lectura (1 h) para varias rutas. Las rutas sin firma se omiten. */
export async function signPaths(supabase: SupabaseClient, paths: (string | null | undefined)[], expiresIn = 3600) {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(unique, expiresIn);
  if (error) {
    console.error("createSignedUrls", error.message);
    return map;
  }
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) map.set(item.path, item.signedUrl);
  }
  return map;
}

/**
 * Lee como máximo `bytes` del inicio de un objeto (para comprobar su firma) sin
 * descargar el archivo completo aunque el servidor ignore la cabecera Range.
 */
export async function readObjectHead(supabase: SupabaseClient, path: string, bytes = 4096): Promise<Uint8Array | null> {
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, 60);
  if (error || !data) return null;
  // AbortController (no reader.cancel): Next.js duplica el cuerpo de fetch y cancel() no
  // terminaría; abort() corta la conexión de inmediato. También limita el tiempo de espera.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  const out = new Uint8Array(bytes);
  let filled = 0;
  try {
    const res = await fetch(data.signedUrl, {
      headers: { Range: `bytes=0-${bytes - 1}` },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok || !res.body) return null;
    const reader = res.body.getReader();
    while (filled < bytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const take = Math.min(value.length, bytes - filled);
      out.set(value.subarray(0, take), filled);
      filled += take;
    }
  } catch {
    if (filled === 0) return null;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  return out.subarray(0, filled);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

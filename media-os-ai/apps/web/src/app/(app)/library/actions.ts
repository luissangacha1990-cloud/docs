"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  MEDIA_KINDS,
  USER_VIDEO_JOBS,
  can,
  checkFileMetadata,
  checkFileSignature,
  mediaJobParamsSchemas,
  sanitizeFilename,
  updateMediaMetadataSchema,
  type MediaJobKind,
  type MediaKind,
} from "@media-os/core";
import { requireSession } from "@/lib/auth";
import { getSupabasePublicEnv } from "@/lib/env";
import { friendlyDbError, zodFieldErrors, type FormState } from "@/lib/forms";
import { MEDIA_BUCKET, isUuid, maxUploadBytes, readObjectHead } from "@/lib/media";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_PERMISSION = "Tu rol no tiene permiso para realizar esta acción.";

// -----------------------------------------------------------------------------
// Subida en dos pasos: 1) registrar + URL firmada; 2) el navegador sube; 3) confirmar
// -----------------------------------------------------------------------------
export type UploadTicket =
  | { ok: true; assetId: string; signedUrl: string; mime: string; apiKey: string }
  | { ok: false; message: string };

export async function requestUpload(input: {
  brandId: string;
  kind: string;
  filename: string;
  size: number;
}): Promise<UploadTicket> {
  const ctx = await requireSession();
  if (!can(ctx.role, "media.upload")) return { ok: false, message: NO_PERMISSION };
  if (!isUuid(input.brandId)) return { ok: false, message: "Selecciona una marca." };
  if (!(MEDIA_KINDS as readonly string[]).includes(input.kind)) return { ok: false, message: "Tipo de archivo no válido." };
  const kind = input.kind as MediaKind;
  const filename = String(input.filename ?? "").slice(0, 255);
  const check = checkFileMetadata(kind, filename, Number(input.size), maxUploadBytes());
  if (!check.ok) return { ok: false, message: check.error };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .rpc("register_media_upload", {
      p_org: ctx.organization.id,
      p_brand: input.brandId,
      p_kind: kind,
      p_filename: filename,
      p_mime: check.mime,
      p_size: Number(input.size),
      p_safe_name: sanitizeFilename(filename),
    })
    .single<{ asset_id: string; storage_path: string }>();
  if (error || !data) {
    console.error("register_media_upload", error);
    if (error?.code === "53400") return { ok: false, message: "No hay espacio suficiente: se superaría la cuota de almacenamiento." };
    return { ok: false, message: error ? friendlyDbError(error) : "No se pudo registrar la subida." };
  }

  const signed = await supabase.storage.from(MEDIA_BUCKET).createSignedUploadUrl(data.storage_path);
  if (signed.error || !signed.data) {
    console.error("createSignedUploadUrl", signed.error);
    await supabase.rpc("reject_media_upload", { p_asset: data.asset_id, p_reason: "No se pudo preparar la subida" });
    return { ok: false, message: "No se pudo preparar la subida. Inténtalo de nuevo." };
  }
  // La clave publicable es pública por diseño; la URL firmada es la que autoriza la subida.
  const apiKey = getSupabasePublicEnv()?.key ?? "";
  return { ok: true, assetId: data.asset_id, signedUrl: signed.data.signedUrl, mime: check.mime, apiKey };
}

export async function completeUpload(assetId: string): Promise<{ ok: boolean; message?: string }> {
  const ctx = await requireSession();
  if (!can(ctx.role, "media.upload")) return { ok: false, message: NO_PERMISSION };
  if (!isUuid(assetId)) return { ok: false, message: "Archivo no válido." };
  const supabase = await createSupabaseServerClient();
  const { data: asset } = await supabase
    .from("media_assets")
    .select("id, kind, status, storage_path, original_filename, size_bytes")
    .eq("id", assetId)
    .eq("organization_id", ctx.organization.id)
    .maybeSingle<{ id: string; kind: MediaKind; status: string; storage_path: string; original_filename: string; size_bytes: number }>();
  if (!asset || asset.status !== "pending_upload") return { ok: false, message: "La subida no está pendiente." };

  const reject = async (reason: string) => {
    await supabase.rpc("reject_media_upload", { p_asset: asset.id, p_reason: reason });
    revalidatePath("/library");
    return { ok: false, message: reason };
  };

  const info = await supabase.storage.from(MEDIA_BUCKET).info(asset.storage_path);
  if (info.error || !info.data) return { ok: false, message: "El archivo todavía no está en el almacenamiento." };
  if (Number(info.data.size) !== Number(asset.size_bytes)) return reject("El tamaño subido no coincide con el declarado.");

  const head = await readObjectHead(supabase, asset.storage_path);
  if (!head) return { ok: false, message: "No se pudo verificar el archivo. Inténtalo de nuevo." };
  const signature = checkFileSignature(asset.kind, asset.original_filename, head);
  if (!signature.ok) return reject(signature.error);

  const { error } = await supabase.from("media_assets").update({ status: "uploaded" }).eq("id", asset.id);
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidatePath("/library");
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Metadatos, archivo y eliminación
// -----------------------------------------------------------------------------
export async function updateMetadata(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "media.upload")) return { ok: false, message: NO_PERMISSION };
  if (!isUuid(assetId)) return { ok: false, message: "Archivo no válido." };
  const parsed = updateMediaMetadataSchema.safeParse({
    title: formData.get("title") ?? "",
    description: formData.get("description") ?? "",
    tags: formData.get("tags") ?? "",
  });
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error) };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("media_assets")
    .update(parsed.data)
    .eq("id", assetId)
    .eq("organization_id", ctx.organization.id);
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidatePath(`/library/${assetId}`);
  return { ok: true, message: "Cambios guardados." };
}

export async function setArchived(assetId: string, archived: boolean): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "media.upload")) return { ok: false, message: NO_PERMISSION };
  if (!isUuid(assetId)) return { ok: false, message: "Archivo no válido." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("media_assets")
    .update({ status: archived ? "archived" : "ready" })
    .eq("id", assetId)
    .eq("organization_id", ctx.organization.id);
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidatePath("/library");
  revalidatePath(`/library/${assetId}`);
  return { ok: true, message: archived ? "Archivo archivado." : "Archivo restaurado." };
}

/** Eliminación definitiva (propietario/administrador) tras confirmación explícita. */
export async function deleteAsset(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (ctx.role !== "owner" && ctx.role !== "administrator") return { ok: false, message: NO_PERMISSION };
  if (!isUuid(assetId)) return { ok: false, message: "Archivo no válido." };
  if (formData.get("confirm") !== "on") return { ok: false, message: "Marca la casilla para confirmar la eliminación." };
  const supabase = await createSupabaseServerClient();
  const { data: asset } = await supabase
    .from("media_assets")
    .select("id, storage_path, poster_path, media_variants (storage_path)")
    .eq("id", assetId)
    .eq("organization_id", ctx.organization.id)
    .maybeSingle<{ id: string; storage_path: string; poster_path: string | null; media_variants: { storage_path: string | null }[] }>();
  if (!asset) return { ok: false, message: "Archivo no encontrado." };
  const paths = [asset.storage_path, asset.poster_path, ...asset.media_variants.map((v) => v.storage_path)].filter(
    (p): p is string => Boolean(p),
  );
  const removed = await supabase.storage.from(MEDIA_BUCKET).remove(paths);
  if (removed.error) return { ok: false, message: "No se pudieron borrar los archivos del almacenamiento." };
  const { error } = await supabase.from("media_assets").delete().eq("id", asset.id);
  if (error) return { ok: false, message: friendlyDbError(error) };
  revalidatePath("/library");
  redirect("/library");
}

// -----------------------------------------------------------------------------
// Video Studio: encolar trabajos (los procesa el worker en segundo plano)
// -----------------------------------------------------------------------------
function jobParams(kind: MediaJobKind, formData: FormData): unknown {
  const num = (name: string) => {
    const raw = formData.get(name);
    if (raw === null || raw === "") return undefined;
    return Number(String(raw).replace(",", "."));
  };
  switch (kind) {
    case "variant":
      return { aspect: formData.get("aspect"), mode: formData.get("mode") };
    case "thumbnail":
      return { at_seconds: num("at_seconds") };
    case "extract_audio":
      return { format: formData.get("format") };
    case "clip": {
      const title = String(formData.get("title") ?? "").trim();
      return { start: num("start"), end: num("end"), ...(title ? { title } : {}) };
    }
    case "compress":
      return { crf: num("crf"), max_height: num("max_height") };
    case "convert":
      return { container: formData.get("container") };
    case "subtitles":
      return { subtitle_asset_id: formData.get("subtitle_asset_id") };
    default:
      return {};
  }
}

export async function enqueueJob(assetId: string, kind: MediaJobKind, _prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  if (!can(ctx.role, "media.upload")) return { ok: false, message: NO_PERMISSION };
  if (!isUuid(assetId) || !USER_VIDEO_JOBS.includes(kind)) return { ok: false, message: "Operación no válida." };
  const parsed = mediaJobParamsSchemas[kind].safeParse(jobParams(kind, formData));
  if (!parsed.success) return { ok: false, fieldErrors: zodFieldErrors(parsed.error), message: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("media_jobs").insert({
    organization_id: ctx.organization.id,
    asset_id: assetId,
    kind,
    params: parsed.data,
    requested_by: ctx.userId,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, message: "Ese trabajo ya está en la cola." };
    return { ok: false, message: friendlyDbError(error) };
  }
  revalidatePath(`/library/${assetId}`);
  return { ok: true, message: "Trabajo en cola. Se procesará en segundo plano." };
}

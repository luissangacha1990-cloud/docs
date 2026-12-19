import { randomUUID } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import type pg from "pg";
import { ZodError } from "zod";
import {
  USER_VIDEO_JOBS,
  formatDuration,
  parseJobParams,
  sanitizeFilename,
  variantPresetForJob,
  type MediaKind,
} from "@media-os/core";
import {
  UnsupportedMediaError,
  assertProbeMatchesKind,
  burnSubtitlesArgs,
  clipArgs,
  compressArgs,
  convertArgs,
  defaultFrameTime,
  extractAudioArgs,
  posterArgs,
  probe,
  runFfmpeg,
  sha256File,
  thumbnailArgs,
  variantArgs,
  type OutputSpec,
} from "@media-os/media-processing";
import { claimNextJob, completeJob, failJob, setProgress, type MediaJob } from "./queue";
import type { StorageAdapter } from "./storage";

export interface WorkerContext {
  db: pg.Pool | pg.Client;
  storage: StorageAdapter;
  workerId: string;
  tmpRoot?: string;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
}

interface AssetRow {
  id: string;
  organization_id: string;
  brand_id: string;
  kind: MediaKind;
  status: string;
  storage_bucket: string;
  storage_path: string;
  original_filename: string;
  mime_type: string;
  title: string | null;
  duration_seconds: string | null;
  width: number | null;
  height: number | null;
  uploaded_by: string | null;
}

/** Error que no merece reintento (archivo inválido, parámetros incorrectos, cuota…). */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}

const isPermanent = (e: unknown) => e instanceof PermanentJobError || e instanceof UnsupportedMediaError || e instanceof ZodError;

function errorMessage(e: unknown): string {
  if (e instanceof ZodError) return `Parámetros no válidos: ${e.issues.map((i) => i.message).join("; ")}`;
  return e instanceof Error ? e.message : String(e);
}

/**
 * Procesa como máximo un trabajo. Devuelve el id del trabajo procesado o null si la cola está vacía.
 */
export async function processNextJob(ctx: WorkerContext): Promise<string | null> {
  const job = await claimNextJob(ctx.db, ctx.workerId);
  if (!job) return null;
  const log = ctx.log ?? (() => {});
  const work = await mkdtemp(join(ctx.tmpRoot ?? tmpdir(), "mos-job-"));
  log("job.start", { id: job.id, kind: job.kind, attempt: job.attempt });
  try {
    const result = await runJob(ctx, job, work);
    await completeJob(ctx.db, job.id, result);
    log("job.done", { id: job.id, kind: job.kind });
  } catch (e) {
    const message = errorMessage(e);
    const final = await failJob(ctx.db, job, message, !isPermanent(e));
    log(final ? "job.failed" : "job.retry", { id: job.id, kind: job.kind, error: message });
    if (final) await onFinalFailure(ctx, job, message).catch(() => {});
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  return job.id;
}

async function loadAsset(db: WorkerContext["db"], id: string, org: string): Promise<AssetRow> {
  const { rows } = await db.query<AssetRow>(
    `select id, organization_id, brand_id, kind, status, storage_bucket, storage_path, original_filename, mime_type,
            title, duration_seconds, width, height, uploaded_by
       from public.media_assets where id = $1 and organization_id = $2`,
    [id, org],
  );
  if (!rows[0]) throw new PermanentJobError("Archivo no encontrado");
  return rows[0];
}

function progressReporter(ctx: WorkerContext, jobId: string) {
  let lastWrite = 0;
  return (pct: number) => {
    const now = Date.now();
    if (now - lastWrite < 2000) return;
    lastWrite = now;
    void setProgress(ctx.db, jobId, pct).catch(() => {});
  };
}

async function runJob(ctx: WorkerContext, job: MediaJob, work: string): Promise<Record<string, unknown>> {
  const asset = await loadAsset(ctx.db, job.asset_id, job.organization_id);
  if (job.kind === "probe") return probeJob(ctx, job, asset, work);

  if (asset.status !== "ready") throw new PermanentJobError("El archivo no está listo (estado: " + asset.status + ")");
  if (USER_VIDEO_JOBS.includes(job.kind) && asset.kind !== "video") {
    throw new PermanentJobError("Esta operación sólo se aplica a videos");
  }

  const input = join(work, "input" + posix.extname(asset.storage_path));
  await ctx.storage.download(asset.storage_bucket, asset.storage_path, input);
  const duration = asset.duration_seconds ? Number(asset.duration_seconds) : null;
  const onProgress = progressReporter(ctx, job.id);
  const assetDir = posix.dirname(asset.storage_path);

  switch (job.kind) {
    case "poster": {
      const out = join(work, "poster.jpg");
      const isVideo = asset.kind === "video";
      await runFfmpeg(posterArgs(input, out, isVideo ? defaultFrameTime(duration) : null, isVideo).args);
      const path = `${assetDir}/poster.jpg`;
      await ctx.storage.upload(asset.storage_bucket, path, out, "image/jpeg");
      await ctx.db.query("update public.media_assets set poster_path = $2 where id = $1", [asset.id, path]);
      return { poster_path: path };
    }

    case "variant":
    case "compress":
    case "convert":
    case "subtitles":
      return variantJob(ctx, job, asset, input, work, duration, onProgress);

    case "thumbnail": {
      const p = parseJobParams("thumbnail", job.params);
      const at = Math.min(p.at_seconds ?? defaultFrameTime(duration), Math.max(0, (duration ?? 0) - 0.1));
      const out = join(work, "thumbnail.jpg");
      const spec = thumbnailArgs(input, out, at);
      await runFfmpeg(spec.args);
      const id = await createDerivedAsset(ctx, asset, "thumbnail", out, spec, `Miniatura ${formatDuration(at)} · ${asset.title ?? ""}`.trim(), `miniatura-${Math.round(at)}s`);
      return { asset_id: id };
    }

    case "extract_audio": {
      const p = parseJobParams("extract_audio", job.params);
      const out = join(work, `audio.${p.format}`);
      const spec = extractAudioArgs(input, out, p.format);
      await runFfmpeg(spec.args, { expectedSeconds: duration, onProgress });
      const id = await createDerivedAsset(ctx, asset, "audio", out, spec, `Audio · ${asset.title ?? ""}`.trim(), "audio");
      return { asset_id: id };
    }

    case "clip": {
      const p = parseJobParams("clip", job.params);
      if (duration !== null && p.start >= duration) throw new PermanentJobError("El inicio del clip supera la duración del video");
      const end = duration !== null ? Math.min(p.end, duration) : p.end;
      const out = join(work, "clip.mp4");
      const spec = clipArgs(input, out, p.start, end);
      await runFfmpeg(spec.args, { expectedSeconds: end - p.start, onProgress });
      const title = p.title || `Clip ${formatDuration(p.start)}–${formatDuration(end)} · ${asset.title ?? ""}`.trim();
      const id = await createDerivedAsset(ctx, asset, "video", out, spec, title, `clip-${Math.round(p.start)}-${Math.round(end)}`);
      return { asset_id: id, start: p.start, end };
    }

    default:
      throw new PermanentJobError(`Tipo de trabajo desconocido: ${job.kind as string}`);
  }
}

// -----------------------------------------------------------------------------
// probe: checksum, metadatos técnicos, validación del contenido real y duplicados
// -----------------------------------------------------------------------------
async function probeJob(ctx: WorkerContext, job: MediaJob, asset: AssetRow, work: string) {
  if (!["uploaded", "processing", "failed"].includes(asset.status)) {
    throw new PermanentJobError(`Estado inesperado para el análisis: ${asset.status}`);
  }
  await ctx.db.query("update public.media_assets set status = 'processing', error = null where id = $1", [asset.id]);
  const input = join(work, "input" + posix.extname(asset.storage_path));
  await ctx.storage.download(asset.storage_bucket, asset.storage_path, input);
  const { size } = await stat(input);
  const checksum = await sha256File(input);

  let info;
  try {
    info = await probe(input);
  } catch (e) {
    throw new UnsupportedMediaError(`No es un archivo multimedia válido: ${errorMessage(e).slice(0, 200)}`);
  }
  assertProbeMatchesKind(asset.kind, info);

  const { rows: dupes } = await ctx.db.query<{ id: string; title: string | null }>(
    `select id, title from public.media_assets
      where organization_id = $1 and checksum_sha256 = $2 and id <> $3 and status <> 'failed'
      order by created_at limit 5`,
    [asset.organization_id, checksum, asset.id],
  );

  const metadata = {
    probe: {
      format: info.formatName,
      video_codec: info.videoCodec,
      audio_codec: info.audioCodec,
      fps: info.fps,
      bit_rate: info.bitRate,
      rotation: info.rotation,
      has_audio: info.hasAudio,
      audio_channels: info.audioChannels,
      sample_rate: info.sampleRate,
    },
    ...(dupes.length > 0 ? { duplicate_of: dupes.map((d) => d.id) } : {}),
  };

  const isMedia = asset.kind !== "subtitle";
  await ctx.db.query(
    `update public.media_assets
        set status = 'ready', checksum_sha256 = $2, size_bytes = $3, duration_seconds = $4,
            width = $5, height = $6, metadata = metadata || $7::jsonb, error = null
      where id = $1`,
    [asset.id, checksum, size, isMedia ? info.durationSeconds : null, info.width, info.height, metadata],
  );

  if (dupes.length > 0) {
    await ctx.db.query(
      `insert into public.notifications (organization_id, user_id, type, severity, title, body, link)
       values ($1, $2, 'media.duplicate', 'warning', $3, $4, $5)`,
      [
        asset.organization_id,
        asset.uploaded_by,
        "Posible archivo duplicado",
        `«${asset.title ?? asset.original_filename}» es idéntico a ${dupes.length === 1 ? "otro archivo" : `${dupes.length} archivos`} de la biblioteca.`,
        `/library/${asset.id}`,
      ],
    );
  }

  if (asset.kind === "video" || asset.kind === "image" || asset.kind === "thumbnail") {
    await ctx.db.query(
      `insert into public.media_jobs (organization_id, asset_id, kind) values ($1, $2, 'poster') on conflict do nothing`,
      [asset.organization_id, asset.id],
    );
  }
  return { checksum, size, duplicates: dupes.length };
}

// -----------------------------------------------------------------------------
// Variantes (mismo archivo en otro formato): media_variants
// -----------------------------------------------------------------------------
async function variantJob(
  ctx: WorkerContext,
  job: MediaJob,
  asset: AssetRow,
  input: string,
  work: string,
  duration: number | null,
  onProgress: (pct: number) => void,
) {
  const preset = variantPresetForJob(job.kind, job.params);
  if (!preset) throw new PermanentJobError("Trabajo sin variante");
  const aspect = job.kind === "variant" ? parseJobParams("variant", job.params).aspect : "original";
  await ctx.db.query(
    `insert into public.media_variants (organization_id, asset_id, preset, aspect_ratio, status)
     values ($1, $2, $3, $4, 'processing')
     on conflict (asset_id, preset) do update set status = 'processing', error = null`,
    [asset.organization_id, asset.id, preset, aspect],
  );

  let spec: OutputSpec;
  let cwd: string | undefined;
  const outBase = join(work, "output");
  switch (job.kind) {
    case "variant": {
      const p = parseJobParams("variant", job.params);
      spec = variantArgs(input, `${outBase}.mp4`, p.aspect, p.mode);
      break;
    }
    case "compress": {
      const p = parseJobParams("compress", job.params);
      spec = compressArgs(input, `${outBase}.mp4`, p.crf, p.max_height);
      break;
    }
    case "convert": {
      const p = parseJobParams("convert", job.params);
      spec = convertArgs(input, `${outBase}.${p.container}`, p.container);
      break;
    }
    case "subtitles": {
      const p = parseJobParams("subtitles", job.params);
      const sub = await loadAsset(ctx.db, p.subtitle_asset_id, asset.organization_id).catch(() => null);
      if (!sub || sub.kind !== "subtitle" || sub.status !== "ready") {
        throw new PermanentJobError("El archivo de subtítulos no existe o no está listo");
      }
      const subName = `subs${posix.extname(sub.storage_path).toLowerCase()}`;
      await ctx.storage.download(sub.storage_bucket, sub.storage_path, join(work, subName));
      spec = burnSubtitlesArgs(input, `${outBase}.mp4`, subName);
      cwd = work;
      break;
    }
    default:
      throw new PermanentJobError("Trabajo sin variante");
  }
  const output = `${outBase}.${spec.ext}`;
  await runFfmpeg(spec.args, { cwd, expectedSeconds: duration, onProgress });
  const info = await probe(output);
  const { size } = await stat(output);
  await assertQuota(ctx, asset.organization_id, size);

  const path = `${posix.dirname(asset.storage_path)}/variants/${preset}.${spec.ext}`;
  await ctx.storage.upload(asset.storage_bucket, path, output, spec.mime);
  await ctx.db.query(
    `update public.media_variants
        set status = 'ready', storage_bucket = $3, storage_path = $4, mime_type = $5, size_bytes = $6,
            width = $7, height = $8, duration_seconds = $9, error = null
      where asset_id = $1 and preset = $2`,
    [asset.id, preset, asset.storage_bucket, path, spec.mime, size, info.width, info.height, info.durationSeconds],
  );
  return { preset, storage_path: path, size };
}

// -----------------------------------------------------------------------------
// Nuevos archivos derivados (miniatura, audio, clip): se analizan como una subida más
// -----------------------------------------------------------------------------
async function createDerivedAsset(
  ctx: WorkerContext,
  source: AssetRow,
  kind: MediaKind,
  file: string,
  spec: OutputSpec,
  title: string,
  baseName: string,
): Promise<string> {
  const { size } = await stat(file);
  await assertQuota(ctx, source.organization_id, size);
  const id = randomUUID();
  const sourceStem = sanitizeFilename(source.original_filename).replace(/\.[a-z0-9]+$/, "").slice(0, 50);
  const safeName = sanitizeFilename(`${sourceStem}-${baseName}.${spec.ext}`);
  const path = `${source.organization_id}/${source.brand_id}/${id}/${safeName}`;
  await ctx.db.query(
    `insert into public.media_assets (id, organization_id, brand_id, kind, status, storage_bucket, storage_path,
                                      original_filename, mime_type, size_bytes, title, uploaded_by, source_asset_id)
     values ($1, $2, $3, $4, 'pending_upload', $5, $6, $7, $8, $9, $10, $11, $12)`,
    [id, source.organization_id, source.brand_id, kind, source.storage_bucket, path, safeName, spec.mime, size,
     title.slice(0, 200), source.uploaded_by, source.id],
  );
  try {
    await ctx.storage.upload(source.storage_bucket, path, file, spec.mime);
  } catch (e) {
    await ctx.db.query("delete from public.media_assets where id = $1", [id]);
    throw e;
  }
  // pending_upload → uploaded encola el análisis técnico (trigger), igual que una subida manual.
  await ctx.db.query("update public.media_assets set status = 'uploaded' where id = $1", [id]);
  return id;
}

async function assertQuota(ctx: WorkerContext, org: string, extraBytes: number) {
  const { rows } = await ctx.db.query<{ used: string; quota: string }>(
    `select coalesce((select sum(size_bytes) from public.media_assets where organization_id = $1), 0)
          + coalesce((select sum(size_bytes) from public.media_variants where organization_id = $1), 0) as used,
            (select storage_quota_bytes from public.organizations where id = $1) as quota`,
    [org],
  );
  const used = Number(rows[0]?.used ?? 0);
  const quota = Number(rows[0]?.quota ?? 0);
  if (used + extraBytes > quota) throw new PermanentJobError("Cuota de almacenamiento superada");
}

// -----------------------------------------------------------------------------
// Fallo definitivo: reflejarlo en el archivo / variante y avisar
// -----------------------------------------------------------------------------
async function onFinalFailure(ctx: WorkerContext, job: MediaJob, message: string) {
  const asset = await loadAsset(ctx.db, job.asset_id, job.organization_id);
  if (job.kind === "probe") {
    await ctx.db.query("update public.media_assets set status = 'failed', error = $2 where id = $1", [asset.id, message.slice(0, 1000)]);
  } else {
    let preset: string | null = null;
    try {
      preset = variantPresetForJob(job.kind, job.params);
    } catch {
      preset = null;
    }
    if (preset) {
      await ctx.db.query(
        "update public.media_variants set status = 'failed', error = $3 where asset_id = $1 and preset = $2",
        [asset.id, preset, message.slice(0, 1000)],
      );
    }
  }
  if (job.kind === "poster") return; // la vista previa es secundaria: no notificar
  await ctx.db.query(
    `insert into public.notifications (organization_id, user_id, type, severity, title, body, link)
     values ($1, $2, 'media.job_failed', 'error', $3, $4, $5)`,
    [
      job.organization_id,
      job.requested_by ?? asset.uploaded_by,
      "Falló el procesamiento de un archivo",
      `«${asset.title ?? asset.original_filename}»: ${message.slice(0, 300)}`,
      `/library/${asset.id}`,
    ],
  );
}

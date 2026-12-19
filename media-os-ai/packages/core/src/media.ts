import { z } from "zod";

/**
 * Reglas de archivos multimedia compartidas por la web, el worker y las pruebas.
 * La validación se hace en tres capas: extensión + MIME declarado (aquí),
 * firma binaria real de los primeros bytes (detectFileFamily) y, para video y
 * audio, el análisis con FFprobe en el worker.
 */

export const MEDIA_KINDS = ["video", "image", "audio", "thumbnail", "subtitle"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const MEDIA_KIND_LABELS: Record<MediaKind, string> = {
  video: "Video",
  image: "Imagen",
  audio: "Audio",
  thumbnail: "Miniatura",
  subtitle: "Subtítulos",
};

export const MEDIA_STATUSES = ["pending_upload", "uploaded", "processing", "ready", "failed", "archived"] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];
export const MEDIA_STATUS_LABELS: Record<MediaStatus, string> = {
  pending_upload: "Subiendo",
  uploaded: "En cola de análisis",
  processing: "Procesando",
  ready: "Listo",
  failed: "Error",
  archived: "Archivado",
};

/** Familias de formato detectables por firma binaria. */
export type FileFamily = "isobmff" | "ebml" | "jpeg" | "png" | "webp" | "mp3" | "wav" | "ogg" | "srt" | "vtt";

interface FileRule {
  mime: string;
  family: FileFamily;
}

/** Extensiones permitidas por tipo, con su MIME canónico y su familia binaria. */
export const FILE_RULES: Record<MediaKind, Record<string, FileRule>> = {
  video: {
    mp4: { mime: "video/mp4", family: "isobmff" },
    m4v: { mime: "video/x-m4v", family: "isobmff" },
    mov: { mime: "video/quicktime", family: "isobmff" },
    webm: { mime: "video/webm", family: "ebml" },
    mkv: { mime: "video/x-matroska", family: "ebml" },
  },
  image: {
    jpg: { mime: "image/jpeg", family: "jpeg" },
    jpeg: { mime: "image/jpeg", family: "jpeg" },
    png: { mime: "image/png", family: "png" },
    webp: { mime: "image/webp", family: "webp" },
  },
  // YouTube thumbnails.set acepta JPEG y PNG.
  thumbnail: {
    jpg: { mime: "image/jpeg", family: "jpeg" },
    jpeg: { mime: "image/jpeg", family: "jpeg" },
    png: { mime: "image/png", family: "png" },
  },
  audio: {
    mp3: { mime: "audio/mpeg", family: "mp3" },
    m4a: { mime: "audio/mp4", family: "isobmff" },
    wav: { mime: "audio/wav", family: "wav" },
    ogg: { mime: "audio/ogg", family: "ogg" },
  },
  subtitle: {
    srt: { mime: "application/x-subrip", family: "srt" },
    vtt: { mime: "text/vtt", family: "vtt" },
  },
};

/** Todos los MIME canónicos (para la lista blanca del bucket). */
export const ALLOWED_MIME_TYPES = [
  ...new Set(Object.values(FILE_RULES).flatMap((rules) => Object.values(rules).map((r) => r.mime))),
].sort();

const MB = 1024 * 1024;

/**
 * Tamaño máximo por tipo. El límite efectivo es el menor entre éste y el
 * límite global del proyecto Supabase (50 MB en el plan Free). Se puede
 * reducir o ampliar con MEDIA_MAX_UPLOAD_MB en el servidor.
 */
export const DEFAULT_MAX_BYTES: Record<MediaKind, number> = {
  video: 5 * 1024 * MB, // tope de la subida estándar de Supabase (5 GB)
  image: 20 * MB,
  thumbnail: 2 * MB, // límite de miniaturas personalizadas de YouTube
  audio: 500 * MB,
  subtitle: 2 * MB,
};

export function maxBytesFor(kind: MediaKind, globalMaxBytes?: number): number {
  const base = DEFAULT_MAX_BYTES[kind];
  return globalMaxBytes && globalMaxBytes > 0 ? Math.min(base, globalMaxBytes) : base;
}

export function fileExtension(filename: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(filename.trim());
  return m ? m[1]!.toLowerCase() : "";
}

/** Nombre seguro para la ruta de almacenamiento: ASCII, sin rutas ni caracteres especiales. */
export function sanitizeFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "archivo";
  const ext = fileExtension(base);
  const stem = (ext ? base.slice(0, -(ext.length + 1)) : base)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 80)
    .toLowerCase();
  return `${stem || "archivo"}${ext ? `.${ext}` : ""}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

// -----------------------------------------------------------------------------
// Firma binaria
// -----------------------------------------------------------------------------
const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

/** Detecta la familia real del archivo a partir de sus primeros bytes (≥ 16). */
export function detectFileFamily(bytes: Uint8Array): FileFamily | null {
  if (bytes.length < 4) return null;
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") return "isobmff";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "ebml";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return "png";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF") {
    const tag = ascii(bytes, 8, 12);
    if (tag === "WEBP") return "webp";
    if (tag === "WAVE") return "wav";
  }
  if (ascii(bytes, 0, 4) === "OggS") return "ogg";
  if (ascii(bytes, 0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0)) return "mp3";

  // Texto (subtítulos): sin bytes nulos.
  if (bytes.includes(0)) return null;
  let text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  text = text.trimStart();
  if (text.startsWith("WEBVTT")) return "vtt";
  if (/^\d+\s*\r?\n\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(text)) return "srt";
  return null;
}

export type FileCheck =
  | { ok: true; mime: string; ext: string; family: FileFamily }
  | { ok: false; error: string };

/** Valida nombre/extensión/tamaño antes de subir (sin leer el contenido). */
export function checkFileMetadata(
  kind: MediaKind,
  filename: string,
  sizeBytes: number,
  globalMaxBytes?: number,
): FileCheck {
  const ext = fileExtension(filename);
  const rule = FILE_RULES[kind][ext];
  if (!rule) {
    return {
      ok: false,
      error: `Formato no permitido para ${MEDIA_KIND_LABELS[kind].toLowerCase()}. Usa: ${Object.keys(FILE_RULES[kind]).join(", ")}.`,
    };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return { ok: false, error: "El archivo está vacío." };
  const max = maxBytesFor(kind, globalMaxBytes);
  if (sizeBytes > max) return { ok: false, error: `El archivo supera el máximo permitido (${formatBytes(max)}).` };
  return { ok: true, mime: rule.mime, ext, family: rule.family };
}

/** Tipo sugerido por la extensión (las miniaturas se eligen explícitamente). */
export function kindFromFilename(filename: string): MediaKind | null {
  const ext = fileExtension(filename);
  for (const kind of ["video", "image", "audio", "subtitle"] as const) {
    if (FILE_RULES[kind][ext]) return kind;
  }
  return null;
}

/** Comprueba que el contenido real coincide con la extensión declarada. */
export function checkFileSignature(kind: MediaKind, filename: string, head: Uint8Array): FileCheck {
  const ext = fileExtension(filename);
  const rule = FILE_RULES[kind][ext];
  if (!rule) return { ok: false, error: "Formato no permitido." };
  const family = detectFileFamily(head);
  if (family !== rule.family) {
    return { ok: false, error: "El contenido del archivo no coincide con su extensión." };
  }
  return { ok: true, mime: rule.mime, ext, family };
}

// -----------------------------------------------------------------------------
// Video Studio: formatos y trabajos
// -----------------------------------------------------------------------------
export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:5"] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

export const ASPECT_LABELS: Record<AspectRatio, string> = {
  "16:9": "16:9 horizontal (YouTube)",
  "9:16": "9:16 vertical (Shorts, Reels, TikTok)",
  "1:1": "1:1 cuadrado",
  "4:5": "4:5 vertical (feed de Instagram)",
};

/** Resolución de salida por formato (lado mayor 1920 / 1080). */
export const ASPECT_SIZES: Record<AspectRatio, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
};

/**
 * fit  = cabe entero, con bandas (desenfoque del propio video) — nunca recorta ni deforma.
 * fill = llena el cuadro recortando al centro — nunca deforma.
 */
export const FRAME_MODES = ["fit", "fill"] as const;
export type FrameMode = (typeof FRAME_MODES)[number];
export const FRAME_MODE_LABELS: Record<FrameMode, string> = {
  fit: "Ajustar (sin recortar, con fondo desenfocado)",
  fill: "Rellenar (recorte centrado)",
};

export function variantPreset(aspect: AspectRatio, mode: FrameMode): string {
  return `${aspect.replace(":", "x")}-${mode}`;
}

export const MEDIA_JOB_KINDS = [
  "probe",
  "poster",
  "thumbnail",
  "variant",
  "extract_audio",
  "clip",
  "compress",
  "convert",
  "subtitles",
] as const;
export type MediaJobKind = (typeof MEDIA_JOB_KINDS)[number];

export const MEDIA_JOB_LABELS: Record<MediaJobKind, string> = {
  probe: "Análisis técnico",
  poster: "Vista previa",
  thumbnail: "Miniatura",
  variant: "Versión por formato",
  extract_audio: "Extracción de audio",
  clip: "Recorte (clip)",
  compress: "Compresión",
  convert: "Conversión de formato",
  subtitles: "Subtítulos incrustados",
};

const seconds = z.number().min(0).max(24 * 3600);

export const mediaJobParamsSchemas = {
  probe: z.object({}).strict(),
  poster: z.object({}).strict(),
  thumbnail: z.object({ at_seconds: seconds.optional() }).strict(),
  variant: z.object({ aspect: z.enum(ASPECT_RATIOS), mode: z.enum(FRAME_MODES) }).strict(),
  extract_audio: z.object({ format: z.enum(["mp3", "m4a"]) }).strict(),
  clip: z
    .object({ start: seconds, end: seconds, title: z.string().trim().max(200).optional() })
    .strict()
    .refine((v) => v.end > v.start, "El final debe ser posterior al inicio")
    .refine((v) => v.end - v.start <= 3 * 3600, "Clip demasiado largo"),
  compress: z
    .object({
      crf: z.number().int().min(18).max(35),
      max_height: z.union([z.literal(2160), z.literal(1440), z.literal(1080), z.literal(720), z.literal(480)]),
    })
    .strict(),
  convert: z.object({ container: z.enum(["mp4", "webm", "mov"]) }).strict(),
  subtitles: z.object({ subtitle_asset_id: z.uuid() }).strict(),
} satisfies Record<MediaJobKind, z.ZodType>;

export type MediaJobParams<K extends MediaJobKind> = z.infer<(typeof mediaJobParamsSchemas)[K]>;

export function parseJobParams<K extends MediaJobKind>(kind: K, params: unknown): MediaJobParams<K> {
  return mediaJobParamsSchemas[kind].parse(params ?? {}) as MediaJobParams<K>;
}

/** Nombre de la variante que genera un trabajo (null = el trabajo produce otro tipo de salida). */
export function variantPresetForJob(kind: MediaJobKind, params: unknown): string | null {
  switch (kind) {
    case "variant": {
      const p = parseJobParams("variant", params);
      return variantPreset(p.aspect, p.mode);
    }
    case "compress": {
      const p = parseJobParams("compress", params);
      return `compressed-${p.max_height}p-crf${p.crf}`;
    }
    case "convert":
      return `converted-${parseJobParams("convert", params).container}`;
    case "subtitles":
      return `subtitled-${parseJobParams("subtitles", params).subtitle_asset_id.slice(0, 8)}`;
    default:
      return null;
  }
}

/** Trabajos que el usuario puede solicitar sobre un video (probe/poster son automáticos). */
export const USER_VIDEO_JOBS: MediaJobKind[] = ["thumbnail", "variant", "extract_audio", "clip", "compress", "convert", "subtitles"];

export const updateMediaMetadataSchema = z.object({
  title: z
    .string()
    .trim()
    .max(200, "Máximo 200 caracteres")
    .transform((v) => (v === "" ? null : v)),
  description: z
    .string()
    .trim()
    .max(5000, "Máximo 5000 caracteres")
    .transform((v) => (v === "" ? null : v)),
  tags: z
    .string()
    .optional()
    .transform((v) =>
      [...new Set((v ?? "").split(/[\n,]/).map((t) => t.trim().slice(0, 50)).filter(Boolean))].slice(0, 30),
    ),
});

import type { MediaKind } from "@media-os/core";
import { FFPROBE_BIN, runProcess } from "./run";

export interface ProbeResult {
  formatName: string;
  durationSeconds: number | null;
  /** Dimensiones de visualización (ya corregidas por rotación). */
  width: number | null;
  height: number | null;
  rotation: number;
  fps: number | null;
  bitRate: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  hasVideo: boolean;
  hasAudio: boolean;
  audioChannels: number | null;
  sampleRate: number | null;
}

/**
 * Contenedores aceptados por tipo de archivo. Cualquier otro demuxer (listas HLS, concat,
 * formatos raros) se rechaza ANTES de transcodificar: evita lecturas de archivos locales
 * o accesos de red provocados por archivos manipulados.
 */
const ALLOWED_FORMATS: Record<MediaKind, string[]> = {
  video: ["mov", "mp4", "m4a", "3gp", "3g2", "mj2", "matroska", "webm"],
  image: ["image2", "jpeg_pipe", "png_pipe", "webp_pipe"],
  thumbnail: ["image2", "jpeg_pipe", "png_pipe"],
  audio: ["mp3", "mov", "mp4", "m4a", "3gp", "3g2", "mj2", "wav", "ogg"],
  subtitle: ["srt", "webvtt"],
};

export class UnsupportedMediaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedMediaError";
  }
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

function parseRate(rate: unknown): number | null {
  if (typeof rate !== "string") return null;
  const [a, b] = rate.split("/").map(Number);
  if (!a || !b) return null;
  return Math.round((a / b) * 100) / 100;
}

interface RawStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  channels?: number;
  sample_rate?: string;
  tags?: Record<string, string>;
  side_data_list?: Array<{ rotation?: number }>;
  disposition?: { attached_pic?: number };
}

export function parseProbeJson(json: string): ProbeResult {
  const data = JSON.parse(json) as { format?: Record<string, unknown>; streams?: RawStream[] };
  const streams = data.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const audio = streams.find((s) => s.codec_type === "audio");
  const rotationRaw = num(video?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation) ?? num(video?.tags?.rotate) ?? 0;
  const rotation = ((Math.round(rotationRaw) % 360) + 360) % 360;
  const swap = rotation === 90 || rotation === 270;
  const w = video?.width ?? null;
  const h = video?.height ?? null;
  const duration = num(data.format?.duration);
  return {
    formatName: String(data.format?.format_name ?? ""),
    durationSeconds: duration !== null && duration > 0 ? Math.round(duration * 1000) / 1000 : null,
    width: swap ? h : w,
    height: swap ? w : h,
    rotation,
    fps: parseRate(video?.avg_frame_rate),
    bitRate: num(data.format?.bit_rate),
    videoCodec: video?.codec_name ?? null,
    audioCodec: audio?.codec_name ?? null,
    hasVideo: Boolean(video),
    hasAudio: Boolean(audio),
    audioChannels: audio?.channels ?? null,
    sampleRate: num(audio?.sample_rate),
  };
}

export async function probe(path: string, options: { timeoutMs?: number } = {}): Promise<ProbeResult> {
  const { stdout } = await runProcess(
    FFPROBE_BIN,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", "--", path],
    { timeoutMs: options.timeoutMs ?? 60_000 },
  );
  return parseProbeJson(stdout);
}

/** Comprueba que el contenido real corresponde al tipo declarado. Lanza UnsupportedMediaError. */
export function assertProbeMatchesKind(kind: MediaKind, info: ProbeResult): void {
  const formats = info.formatName.split(",");
  if (!formats.some((f) => ALLOWED_FORMATS[kind].includes(f))) {
    throw new UnsupportedMediaError(`Formato de contenedor no admitido para ${kind}: ${info.formatName || "desconocido"}`);
  }
  if (kind === "video" && !info.hasVideo) throw new UnsupportedMediaError("El archivo no contiene pista de video");
  if (kind === "audio" && !info.hasAudio) throw new UnsupportedMediaError("El archivo no contiene pista de audio");
  if ((kind === "image" || kind === "thumbnail") && !info.hasVideo) throw new UnsupportedMediaError("Imagen no legible");
  if ((kind === "video" || kind === "image" || kind === "thumbnail") && (!info.width || !info.height)) {
    throw new UnsupportedMediaError("No se pudieron leer las dimensiones");
  }
}

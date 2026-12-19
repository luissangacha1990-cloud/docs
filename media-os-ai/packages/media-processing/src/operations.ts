import { isAbsolute } from "node:path";
import { ASPECT_SIZES, type AspectRatio, type FrameMode, type MediaJobParams } from "@media-os/core";

/**
 * Constructores de argumentos de FFmpeg. Funciones puras: fáciles de probar y auditar.
 * Reglas comunes:
 *  - nunca se deforma la imagen: se escala conservando proporción y luego se recorta (fill)
 *    o se completa con fondo desenfocado (fit); `setsar=1` garantiza píxeles cuadrados;
 *  - H.264 + AAC + yuv420p + faststart = máxima compatibilidad con YouTube, Instagram, Facebook y TikTok;
 *  - `-map_metadata -1` elimina metadatos del original (p. ej. ubicación GPS del móvil).
 */

export interface OutputSpec {
  args: string[];
  ext: string;
  mime: string;
}

const H264 = ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-movflags", "+faststart"];
const AAC = ["-c:a", "aac", "-b:a", "160k", "-ac", "2"];
const COMMON_OUT = ["-map_metadata", "-1", "-sn", "-dn"];

function file(path: string): string {
  if (!isAbsolute(path)) throw new Error("Las rutas de FFmpeg deben ser absolutas");
  return `file:${path}`;
}

function seconds(v: number): string {
  return Math.max(0, v).toFixed(3);
}

/** Filtro que lleva cualquier fuente a W×H sin deformar. */
export function frameFilter(width: number, height: number, mode: FrameMode, input = "0:v", output = "v"): string {
  const cover = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
  if (mode === "fill") return `[${input}]${cover},setsar=1,format=yuv420p[${output}]`;
  return [
    `[${input}]split=2[bg][fg]`,
    `[bg]${cover},boxblur=20:2,setsar=1[bgb]`,
    `[fg]scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1[fgs]`,
    `[bgb][fgs]overlay=(W-w)/2:(H-h)/2,format=yuv420p[${output}]`,
  ].join(";");
}

/** Versión por formato (16:9, 9:16, 1:1, 4:5). */
export function variantArgs(input: string, output: string, aspect: AspectRatio, mode: FrameMode, crf = 21): OutputSpec {
  const { width, height } = ASPECT_SIZES[aspect];
  return {
    args: [
      "-i", file(input),
      "-filter_complex", frameFilter(width, height, mode),
      "-map", "[v]", "-map", "0:a?",
      ...H264, "-crf", String(crf), ...AAC, ...COMMON_OUT,
      "-f", "mp4", file(output),
    ],
    ext: "mp4",
    mime: "video/mp4",
  };
}

/** Vista previa pequeña (JPG, 640 px de ancho) para la cuadrícula de la biblioteca. */
export function posterArgs(input: string, output: string, atSeconds: number | null, isVideo: boolean): OutputSpec {
  const seek = isVideo && atSeconds !== null ? ["-ss", seconds(atSeconds)] : [];
  return {
    args: [
      ...seek, "-i", file(input),
      "-frames:v", "1",
      "-vf", "scale='min(640,iw)':-2:force_divisible_by=2,setsar=1",
      "-q:v", "4", ...COMMON_OUT, "-an",
      "-f", "image2", "-c:v", "mjpeg", file(output),
    ],
    ext: "jpg",
    mime: "image/jpeg",
  };
}

/** Miniatura 1280×720 (formato recomendado por YouTube) a partir de un fotograma. */
export function thumbnailArgs(input: string, output: string, atSeconds: number): OutputSpec {
  return {
    args: [
      "-ss", seconds(atSeconds), "-i", file(input),
      "-filter_complex", frameFilter(1280, 720, "fit").replace("format=yuv420p", "format=yuvj420p"),
      "-map", "[v]", "-frames:v", "1", "-q:v", "2", ...COMMON_OUT, "-an",
      "-f", "image2", "-c:v", "mjpeg", file(output),
    ],
    ext: "jpg",
    mime: "image/jpeg",
  };
}

export function extractAudioArgs(input: string, output: string, format: MediaJobParams<"extract_audio">["format"]): OutputSpec {
  const codec =
    format === "mp3"
      ? { args: ["-c:a", "libmp3lame", "-q:a", "2"], muxer: "mp3", mime: "audio/mpeg" }
      : { args: ["-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"], muxer: "ipod", mime: "audio/mp4" };
  return {
    args: ["-i", file(input), "-vn", "-map", "0:a:0", ...codec.args, ...COMMON_OUT, "-f", codec.muxer, file(output)],
    ext: format,
    mime: codec.mime,
  };
}

/** Recorte exacto (re-codifica para cortar en el fotograma justo, no en el keyframe más cercano). */
export function clipArgs(input: string, output: string, start: number, end: number): OutputSpec {
  return {
    args: [
      "-ss", seconds(start), "-i", file(input), "-t", seconds(end - start),
      "-map", "0:v:0", "-map", "0:a?",
      "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1",
      ...H264, "-crf", "20", ...AAC, ...COMMON_OUT,
      "-f", "mp4", file(output),
    ],
    ext: "mp4",
    mime: "video/mp4",
  };
}

/** Compresión: limita la altura (sin ampliar nunca) y ajusta la calidad (CRF). */
export function compressArgs(input: string, output: string, crf: number, maxHeight: number): OutputSpec {
  return {
    args: [
      "-i", file(input),
      "-map", "0:v:0", "-map", "0:a?",
      "-vf", `scale=-2:'min(ih,${maxHeight})':force_divisible_by=2,setsar=1`,
      ...H264, "-crf", String(crf), ...AAC, ...COMMON_OUT,
      "-f", "mp4", file(output),
    ],
    ext: "mp4",
    mime: "video/mp4",
  };
}

export function convertArgs(input: string, output: string, container: MediaJobParams<"convert">["container"]): OutputSpec {
  const even = ["-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1"];
  const maps = ["-map", "0:v:0", "-map", "0:a?"];
  if (container === "webm") {
    return {
      args: [
        "-i", file(input), ...maps, ...even,
        "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "4",
        "-pix_fmt", "yuv420p", "-c:a", "libopus", "-b:a", "128k", ...COMMON_OUT,
        "-f", "webm", file(output),
      ],
      ext: "webm",
      mime: "video/webm",
    };
  }
  return {
    args: ["-i", file(input), ...maps, ...even, ...H264, "-crf", "20", ...AAC, ...COMMON_OUT, "-f", container, file(output)],
    ext: container,
    mime: container === "mov" ? "video/quicktime" : "video/mp4",
  };
}

const SAFE_SUBTITLE_NAME = /^[a-z0-9][a-z0-9_-]{0,40}\.(srt|vtt)$/;

/**
 * Subtítulos incrustados. Para no tener que escapar rutas dentro del filtro, el archivo de
 * subtítulos debe estar en el directorio de trabajo (`cwd` del proceso) con un nombre seguro.
 */
export function burnSubtitlesArgs(input: string, output: string, subtitleFileName: string): OutputSpec {
  if (!SAFE_SUBTITLE_NAME.test(subtitleFileName)) throw new Error("Nombre de subtítulos no seguro");
  return {
    args: [
      "-i", file(input),
      "-map", "0:v:0", "-map", "0:a?",
      "-vf", `scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,subtitles=${subtitleFileName}:charenc=UTF-8`,
      ...H264, "-crf", "20", ...AAC, ...COMMON_OUT,
      "-f", "mp4", file(output),
    ],
    ext: "mp4",
    mime: "video/mp4",
  };
}

/** Segundo por defecto para vistas previas/miniaturas: 10 % del video, máx. 5 s. */
export function defaultFrameTime(durationSeconds: number | null): number {
  if (!durationSeconds || durationSeconds <= 0) return 0;
  return Math.min(5, durationSeconds * 0.1);
}

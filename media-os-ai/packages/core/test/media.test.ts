import { describe, expect, it } from "vitest";
import {
  ALLOWED_MIME_TYPES,
  checkFileMetadata,
  checkFileSignature,
  detectFileFamily,
  formatBytes,
  formatDuration,
  maxBytesFor,
  parseJobParams,
  sanitizeFilename,
  updateMediaMetadataSchema,
  variantPresetForJob,
} from "../src";

const bytes = (...parts: Array<number[] | string>) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));
const pad = (b: Uint8Array, n = 32) => {
  const out = new Uint8Array(Math.max(n, b.length));
  out.set(b);
  return out;
};

describe("detección por firma binaria", () => {
  it("reconoce contenedores de video y audio", () => {
    expect(detectFileFamily(pad(bytes([0, 0, 0, 0x20], "ftypisom")))).toBe("isobmff");
    expect(detectFileFamily(pad(bytes([0, 0, 0, 0x14], "ftypqt  ")))).toBe("isobmff");
    expect(detectFileFamily(pad(bytes([0x1a, 0x45, 0xdf, 0xa3])))).toBe("ebml");
    expect(detectFileFamily(pad(bytes("ID3", [4, 0])))).toBe("mp3");
    expect(detectFileFamily(pad(bytes("RIFF", [0, 0, 0, 0], "WAVE")))).toBe("wav");
    expect(detectFileFamily(pad(bytes("OggS")))).toBe("ogg");
  });
  it("reconoce imágenes", () => {
    expect(detectFileFamily(pad(bytes([0xff, 0xd8, 0xff, 0xe0])))).toBe("jpeg");
    expect(detectFileFamily(pad(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))).toBe("png");
    expect(detectFileFamily(pad(bytes("RIFF", [0, 0, 0, 0], "WEBP")))).toBe("webp");
  });
  it("reconoce subtítulos de texto", () => {
    expect(detectFileFamily(new TextEncoder().encode("\uFEFFWEBVTT\n\n00:00.000 --> 00:01.000\nHola"))).toBe("vtt");
    expect(detectFileFamily(new TextEncoder().encode("1\n00:00:01,000 --> 00:00:02,000\nHola\n"))).toBe("srt");
  });
  it("rechaza contenido desconocido o ejecutables", () => {
    expect(detectFileFamily(pad(bytes("MZ", [0x90, 0])))).toBeNull();
    expect(detectFileFamily(new TextEncoder().encode("<script>alert(1)</script>"))).toBeNull();
  });
  it("detecta un ejecutable renombrado como .mp4", () => {
    const r = checkFileSignature("video", "video.mp4", pad(bytes("MZ", [0x90, 0])));
    expect(r.ok).toBe(false);
  });
  it("acepta un PNG real como miniatura y rechaza un webp como miniatura", () => {
    expect(checkFileSignature("thumbnail", "a.png", pad(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).ok).toBe(true);
    expect(checkFileMetadata("thumbnail", "a.webp", 1000).ok).toBe(false);
  });
});

describe("metadatos de archivo", () => {
  it("valida extensión y tamaño por tipo", () => {
    expect(checkFileMetadata("video", "Clip.MP4", 1000)).toMatchObject({ ok: true, mime: "video/mp4", ext: "mp4" });
    expect(checkFileMetadata("video", "doc.pdf", 1000).ok).toBe(false);
    expect(checkFileMetadata("video", "x.mp4", 0).ok).toBe(false);
    expect(checkFileMetadata("thumbnail", "x.jpg", 3 * 1024 * 1024).ok).toBe(false);
  });
  it("aplica el límite global del proyecto (p. ej. 50 MB en Supabase Free)", () => {
    const fifty = 50 * 1024 * 1024;
    expect(maxBytesFor("video", fifty)).toBe(fifty);
    expect(checkFileMetadata("video", "x.mp4", fifty + 1, fifty).ok).toBe(false);
    expect(maxBytesFor("thumbnail", fifty)).toBe(2 * 1024 * 1024);
  });
  it("sanea nombres de archivo", () => {
    expect(sanitizeFilename("../../etc/Mi Vídeo Final!!.MP4")).toBe("mi-video-final.mp4");
    expect(sanitizeFilename("C:\\Users\\x\\ñandú.png")).toBe("nandu.png");
    expect(sanitizeFilename("....")).toBe("archivo");
  });
  it("la lista blanca de MIME no contiene duplicados", () => {
    expect(new Set(ALLOWED_MIME_TYPES).size).toBe(ALLOWED_MIME_TYPES.length);
    expect(ALLOWED_MIME_TYPES).toContain("video/mp4");
  });
  it("formatea tamaños y duraciones", () => {
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(50 * 1024 * 1024)).toBe("50 MB");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(null)).toBe("—");
  });
  it("normaliza etiquetas", () => {
    const r = updateMediaMetadataSchema.parse({ title: " ", description: "x", tags: "a, b\na, , c" });
    expect(r).toEqual({ title: null, description: "x", tags: ["a", "b", "c"] });
  });
});

describe("trabajos del Video Studio", () => {
  it("valida parámetros por tipo de trabajo", () => {
    expect(parseJobParams("variant", { aspect: "9:16", mode: "fill" })).toEqual({ aspect: "9:16", mode: "fill" });
    expect(() => parseJobParams("variant", { aspect: "21:9", mode: "fill" })).toThrow();
    expect(() => parseJobParams("clip", { start: 10, end: 5 })).toThrow();
    expect(() => parseJobParams("compress", { crf: 50, max_height: 1080 })).toThrow();
    expect(() => parseJobParams("probe", { extra: true })).toThrow();
  });
  it("nombra las variantes de forma determinista", () => {
    expect(variantPresetForJob("variant", { aspect: "9:16", mode: "fill" })).toBe("9x16-fill");
    expect(variantPresetForJob("compress", { crf: 28, max_height: 720 })).toBe("compressed-720p-crf28");
    expect(variantPresetForJob("clip", { start: 0, end: 10 })).toBeNull();
  });
});

describe("kindFromFilename", () => {
  it("sugiere el tipo por extensión", async () => {
    const { kindFromFilename } = await import("../src/media");
    expect(kindFromFilename("a.MP4")).toBe("video");
    expect(kindFromFilename("a.png")).toBe("image");
    expect(kindFromFilename("a.m4a")).toBe("audio");
    expect(kindFromFilename("a.vtt")).toBe("subtitle");
    expect(kindFromFilename("a.exe")).toBeNull();
  });
});

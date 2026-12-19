export interface Cue {
  start: number;
  end: number;
  text: string;
}

const TIME = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

function toSeconds(stamp: string): number | null {
  const m = TIME.exec(stamp);
  if (!m) return null;
  const [, h, min, s, ms] = m;
  return Number(h ?? 0) * 3600 + Number(min) * 60 + Number(s) + Number((ms ?? "0").padEnd(3, "0")) / 1000;
}

/** Lee subtítulos SRT o WebVTT. Ignora encabezados, números de bloque y etiquetas. */
export function parseSubtitles(content: string): Cue[] {
  const cues: Cue[] = [];
  const blocks = content.replace(/^\uFEFF/, "").replace(/\r/g, "").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    const timingIndex = lines.findIndex((l) => l.includes("-->"));
    if (timingIndex < 0) continue;
    const [rawStart, rawEnd] = lines[timingIndex]!.split("-->");
    const start = toSeconds(rawStart ?? "");
    const end = toSeconds(rawEnd ?? "");
    if (start === null || end === null || end <= start) continue;
    const text = lines
      .slice(timingIndex + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\{[^}]+\}/g, "")
      .trim();
    if (text) cues.push({ start, end, text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

function stamp(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h > 0 ? `${h}:` : ""}${String(m).padStart(h > 0 ? 2 : 1, "0")}:${String(sec).padStart(2, "0")}`;
}

/**
 * Transcripción con marcas de tiempo para el modelo. Si supera `maxChars`, avisa en
 * lugar de recortar en silencio.
 */
export function transcriptForPrompt(cues: Cue[], maxChars = 120_000): { text: string; truncated: boolean } {
  const lines = cues.map((c) => `[${stamp(c.start)}–${stamp(c.end)}] (${c.start.toFixed(1)}s–${c.end.toFixed(1)}s) ${c.text}`);
  const full = lines.join("\n");
  if (full.length <= maxChars) return { text: full, truncated: false };
  return { text: full.slice(0, maxChars), truncated: true };
}

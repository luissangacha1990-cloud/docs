/** Limpieza y división en fragmentos por párrafos, con solapamiento. */
export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function chunkText(text: string, maxChars = 1200, overlap = 150): string[] {
  const paragraphs = normalizeText(text).split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  const push = () => {
    if (current.trim()) chunks.push(current.trim());
  };
  for (const p of paragraphs) {
    if (p.length > maxChars) {
      push();
      current = '';
      for (let i = 0; i < p.length; i += maxChars - overlap) chunks.push(p.slice(i, i + maxChars).trim());
      continue;
    }
    if ((current + '\n\n' + p).length > maxChars) {
      push();
      const tail = current.slice(-overlap);
      current = tail ? `${tail}\n\n${p}` : p;
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
  }
  push();
  return chunks;
}

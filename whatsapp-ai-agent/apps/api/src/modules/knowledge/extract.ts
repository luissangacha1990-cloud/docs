import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';

export const SUPPORTED_MIME = [
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

/** Extrae texto de un archivo subido. CSV se conserva como texto tabular (filas legibles). */
export async function extractText(buffer: Buffer, mimeType: string): Promise<string> {
  switch (mimeType) {
    case 'application/pdf':
      return (await pdfParse(buffer)).text;
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return (await mammoth.extractRawText({ buffer })).value;
    case 'text/csv':
      return csvToParagraphs(buffer.toString('utf8'));
    case 'text/plain':
    case 'text/markdown':
    case 'application/json':
      return buffer.toString('utf8');
    default:
      throw new Error(`Tipo de archivo no soportado: ${mimeType}`);
  }
}

/** Cada fila del CSV pasa a un párrafo "columna: valor; ..." para que se recupere completa. */
export function csvToParagraphs(csv: string): string {
  const rows = csv.split(/\r?\n/).filter((l) => l.trim());
  if (rows.length < 2) return csv;
  const parse = (line: string) => {
    const out: string[] = [];
    let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = !q;
      else if (c === ',' && !q) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const header = parse(rows[0]);
  return rows.slice(1).map((r) => parse(r).map((v, i) => `${header[i] ?? `col${i + 1}`}: ${v}`).join('; ')).join('\n\n');
}

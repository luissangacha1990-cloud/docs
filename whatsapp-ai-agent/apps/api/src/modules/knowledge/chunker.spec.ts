import { chunkText, normalizeText } from './chunker';
import { csvToParagraphs } from './extract';

describe('chunker', () => {
  it('normaliza espacios y saltos', () => {
    expect(normalizeText('a  \r\n\r\n\r\n\r\nb\t\tc')).toBe('a \n\nb c');
  });
  it('agrupa párrafos sin superar el máximo y con solapamiento', () => {
    const text = Array.from({ length: 30 }, (_, i) => `Párrafo ${i} ` + 'x'.repeat(100)).join('\n\n');
    const chunks = chunkText(text, 500, 50);
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(560);
  });
  it('parte párrafos gigantes', () => {
    expect(chunkText('y'.repeat(3000), 1000, 100).length).toBe(4);
  });
  it('convierte CSV en párrafos legibles respetando comillas', () => {
    const out = csvToParagraphs('sku,nombre,precio\nA1,"Canción, completa",20\nB2,Básica,10');
    expect(out).toBe('sku: A1; nombre: Canción, completa; precio: 20\n\nsku: B2; nombre: Básica; precio: 10');
  });
});

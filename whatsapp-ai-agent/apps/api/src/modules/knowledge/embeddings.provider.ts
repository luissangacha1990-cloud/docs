import { Injectable } from '@nestjs/common';
import { loadEnv } from '../../config/env';

export const EMBEDDING_DIMENSIONS = 1024;

/**
 * Puerto de embeddings. Anthropic no ofrece embeddings propios; su recomendación es Voyage AI.
 * Sin VOYAGE_API_KEY el RAG funciona con búsqueda léxica de PostgreSQL (full-text).
 */
export abstract class EmbeddingsProvider {
  abstract readonly enabled: boolean;
  abstract embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]>;
}

@Injectable()
export class VoyageEmbeddingsProvider extends EmbeddingsProvider {
  private readonly env = loadEnv();
  readonly enabled = Boolean(this.env.VOYAGE_API_KEY);

  async embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]> {
    if (!this.env.VOYAGE_API_KEY) throw new Error('VOYAGE_API_KEY no configurada');
    const res = await fetch('https://api.voyageai.com/v1/embeddings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.env.VOYAGE_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: texts, model: this.env.VOYAGE_MODEL, input_type: kind, output_dimension: EMBEDDING_DIMENSIONS }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Voyage embeddings falló (${res.status})`);
    const json = (await res.json()) as { data: Array<{ embedding: number[]; index: number }> };
    return json.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
  }
}

-- Búsqueda léxica (fallback cuando no hay proveedor de embeddings) y vectorial.
CREATE INDEX IF NOT EXISTS "KnowledgeChunk_fts_idx"
  ON "KnowledgeChunk" USING GIN (to_tsvector('simple', "content"));
CREATE INDEX IF NOT EXISTS "KnowledgeChunk_embedding_idx"
  ON "KnowledgeChunk" USING hnsw ("embedding" vector_cosine_ops);

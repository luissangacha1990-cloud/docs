import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { AuditService } from '../../common/audit/audit.service';
import { chunkText } from './chunker';
import { EmbeddingsProvider } from './embeddings.provider';
import { extractText, SUPPORTED_MIME } from './extract';

export interface KnowledgeHit {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  content: string;
  score: number;
}

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingsProvider,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  async ingest(tenantId: string, userId: string, title: string, mimeType: string, buffer: Buffer) {
    if (!SUPPORTED_MIME.includes(mimeType)) throw new BadRequestException(`Tipo no soportado: ${mimeType}`);
    const doc = await this.prisma.knowledgeDocument.create({
      data: { tenantId, title, mimeType, contentHash: this.crypto.sha256(buffer.toString('base64')) },
    });
    await this.index(doc.id, tenantId, buffer, mimeType);
    await this.audit.record({ tenantId, actorType: 'user', actorId: userId, action: 'knowledge.ingested', entity: 'knowledge_document', entityId: doc.id });
    return this.prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: doc.id }, include: { _count: { select: { chunks: true } } } });
  }

  /** Reindexa sustituyendo los fragmentos (actualización de documento). */
  async replace(tenantId: string, userId: string, documentId: string, mimeType: string, buffer: Buffer) {
    const doc = await this.prisma.knowledgeDocument.findFirst({ where: { id: documentId, tenantId } });
    if (!doc) throw new NotFoundException();
    await this.prisma.knowledgeDocument.update({ where: { id: doc.id }, data: { mimeType, contentHash: this.crypto.sha256(buffer.toString('base64')), status: 'PENDING' } });
    await this.index(doc.id, tenantId, buffer, mimeType);
    await this.audit.record({ tenantId, actorType: 'user', actorId: userId, action: 'knowledge.reindexed', entity: 'knowledge_document', entityId: doc.id });
  }

  async remove(tenantId: string, userId: string, documentId: string) {
    const deleted = await this.prisma.knowledgeDocument.deleteMany({ where: { id: documentId, tenantId } });
    if (!deleted.count) throw new NotFoundException();
    await this.audit.record({ tenantId, actorType: 'user', actorId: userId, action: 'knowledge.deleted', entity: 'knowledge_document', entityId: documentId });
  }

  list(tenantId: string) {
    return this.prisma.knowledgeDocument.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { chunks: true } } } });
  }

  private async index(documentId: string, tenantId: string, buffer: Buffer, mimeType: string) {
    try {
      const chunks = chunkText(await extractText(buffer, mimeType));
      if (!chunks.length) throw new Error('El documento no contiene texto extraíble');
      await this.prisma.knowledgeChunk.deleteMany({ where: { documentId } });
      const vectors = this.embeddings.enabled ? await this.embedBatched(chunks) : null;
      for (let i = 0; i < chunks.length; i++) {
        const id = this.crypto.randomToken(12);
        if (vectors) {
          await this.prisma.$executeRaw`INSERT INTO "KnowledgeChunk" ("id","tenantId","documentId","idx","content","embedding")
            VALUES (${id}, ${tenantId}, ${documentId}, ${i}, ${chunks[i]}, ${JSON.stringify(vectors[i])}::vector)`;
        } else {
          await this.prisma.knowledgeChunk.create({ data: { id, tenantId, documentId, idx: i, content: chunks[i] } });
        }
      }
      await this.prisma.knowledgeDocument.update({ where: { id: documentId }, data: { status: 'INDEXED', error: null } });
    } catch (err) {
      this.logger.error(`Indexación falló ${documentId}: ${(err as Error).message}`);
      await this.prisma.knowledgeDocument.update({ where: { id: documentId }, data: { status: 'FAILED', error: (err as Error).message } });
      throw new BadRequestException(`No se pudo indexar: ${(err as Error).message}`);
    }
  }

  private async embedBatched(chunks: string[]): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < chunks.length; i += 64) out.push(...(await this.embeddings.embed(chunks.slice(i, i + 64), 'document')));
    return out;
  }

  /** Búsqueda filtrada SIEMPRE por tenant. Vectorial si hay embeddings; léxica si no. */
  async search(tenantId: string, query: string, limit = 5): Promise<KnowledgeHit[]> {
    type Row = { documentId: string; title: string; idx: number; content: string; score: number };
    let rows: Row[] = [];
    if (this.embeddings.enabled) {
      const [vec] = await this.embeddings.embed([query], 'query');
      rows = await this.prisma.$queryRaw<Row[]>`
        SELECT c."documentId", d."title", c."idx", c."content", 1 - (c."embedding" <=> ${JSON.stringify(vec)}::vector) AS score
        FROM "KnowledgeChunk" c JOIN "KnowledgeDocument" d ON d."id" = c."documentId"
        WHERE c."tenantId" = ${tenantId} AND c."embedding" IS NOT NULL
        ORDER BY c."embedding" <=> ${JSON.stringify(vec)}::vector LIMIT ${limit}`;
    }
    if (!rows.length) {
      rows = await this.prisma.$queryRaw<Row[]>`
        SELECT c."documentId", d."title", c."idx", c."content",
               ts_rank(to_tsvector('simple', c."content"), websearch_to_tsquery('simple', ${query}))::float AS score
        FROM "KnowledgeChunk" c JOIN "KnowledgeDocument" d ON d."id" = c."documentId"
        WHERE c."tenantId" = ${tenantId}
          AND to_tsvector('simple', c."content") @@ websearch_to_tsquery('simple', ${query})
        ORDER BY score DESC LIMIT ${limit}`;
    }
    if (!rows.length) {
      // Último recurso: alguna palabra significativa (OR) para consultas largas en lenguaje natural.
      const words = query.toLowerCase().split(/\W+/u).filter((w) => w.length > 3).slice(0, 8);
      if (words.length) {
        const orQuery = words.join(' | ');
        rows = await this.prisma.$queryRaw<Row[]>(Prisma.sql`
          SELECT c."documentId", d."title", c."idx", c."content",
                 ts_rank(to_tsvector('simple', c."content"), to_tsquery('simple', ${orQuery}))::float AS score
          FROM "KnowledgeChunk" c JOIN "KnowledgeDocument" d ON d."id" = c."documentId"
          WHERE c."tenantId" = ${tenantId} AND to_tsvector('simple', c."content") @@ to_tsquery('simple', ${orQuery})
          ORDER BY score DESC LIMIT ${limit}`);
      }
    }
    return rows.map((r) => ({ documentId: r.documentId, documentTitle: r.title, chunkIndex: r.idx, content: r.content, score: Number(r.score) }));
  }
}

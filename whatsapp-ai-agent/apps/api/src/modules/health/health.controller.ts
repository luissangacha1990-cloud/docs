import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type IORedis from 'ioredis';
import { Public } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { REDIS } from '../../common/redis/redis.module';
import { LlmClient } from '../ai/llm.client';
import { EmbeddingsProvider } from '../knowledge/embeddings.provider';
import { TranscriptionProvider } from '../media/transcription.provider';

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: IORedis,
    private readonly llm: LlmClient,
    private readonly embeddings: EmbeddingsProvider,
    private readonly transcription: TranscriptionProvider,
  ) {}

  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Listo para tráfico: BD y Redis responden. Informa qué integraciones están configuradas. */
  @Get('ready')
  async ready() {
    const checks: Record<string, string> = {};
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.database = 'ok';
    } catch {
      checks.database = 'down';
    }
    try {
      checks.redis = (await this.redis.ping()) === 'PONG' ? 'ok' : 'down';
    } catch {
      checks.redis = 'down';
    }
    const integrations = {
      anthropic: this.llm.enabled ? 'configured' : 'missing ANTHROPIC_API_KEY',
      embeddings: this.embeddings.enabled ? 'voyage' : 'lexical-fallback (VOYAGE_API_KEY no configurada)',
      transcription: this.transcription.enabled ? 'elevenlabs' : 'disabled (ELEVENLABS_API_KEY no configurada)',
    };
    if (checks.database !== 'ok' || checks.redis !== 'ok') throw new ServiceUnavailableException({ checks, integrations });
    return { status: 'ok', checks, integrations };
  }
}

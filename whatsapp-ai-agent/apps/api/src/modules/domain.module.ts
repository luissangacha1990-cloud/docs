import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma/prisma.module';
import { RedisModule } from '../common/redis/redis.module';
import { CryptoModule } from '../common/crypto/crypto.module';
import { AuditModule } from '../common/audit/audit.service';
import { QueuesModule } from './queues/queues.module';
import { WhatsAppAccountsService } from './whatsapp/whatsapp-accounts.service';
import { WebhookService } from './whatsapp/webhook.service';
import { CloudApiWhatsAppGateway, WhatsAppGateway } from './whatsapp/whatsapp.gateway';
import { ConversationsService } from './messaging/conversations.service';
import { OutboundService } from './messaging/outbound.service';
import { AutomationsService } from './automations/automations.service';
import { ElevenLabsTranscriptionProvider, TranscriptionProvider } from './media/transcription.provider';
import { EmbeddingsProvider, VoyageEmbeddingsProvider } from './knowledge/embeddings.provider';
import { KnowledgeService } from './knowledge/knowledge.service';
import { ToolRegistry } from './tools/tool.registry';
import { MemoryService } from './memory/memory.service';
import { AnthropicLlmClient, LlmClient } from './ai/llm.client';
import { AgentOrchestrator } from './ai/agent.orchestrator';
import { AgentScheduler } from './ai/agent.scheduler';
import { SandboxService } from './sandbox/sandbox.service';
import { QuotaService } from './billing/quota.service';
import { FileStorage, LocalDiskStorage } from './storage/file-storage';
import { OrderDeliveryService } from './crm/order-delivery.service';

/**
 * Servicios de dominio compartidos por la API HTTP y los workers. Los adaptadores externos
 * se registran contra puertos abstractos para poder sustituirlos (pruebas, otro proveedor).
 */
const providers = [
  WhatsAppAccountsService,
  WebhookService,
  { provide: WhatsAppGateway, useClass: CloudApiWhatsAppGateway },
  ConversationsService,
  OutboundService,
  AutomationsService,
  { provide: TranscriptionProvider, useClass: ElevenLabsTranscriptionProvider },
  { provide: EmbeddingsProvider, useClass: VoyageEmbeddingsProvider },
  KnowledgeService,
  ToolRegistry,
  MemoryService,
  { provide: LlmClient, useClass: AnthropicLlmClient },
  AgentOrchestrator,
  AgentScheduler,
  SandboxService,
  QuotaService,
  { provide: FileStorage, useClass: LocalDiskStorage },
  OrderDeliveryService,
];

@Global()
@Module({
  imports: [PrismaModule, RedisModule, CryptoModule, AuditModule, QueuesModule],
  providers,
  exports: providers,
})
export class DomainModule {}

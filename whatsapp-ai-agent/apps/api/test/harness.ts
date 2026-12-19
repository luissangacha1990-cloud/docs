import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { JwtService } from '@nestjs/jwt';
import { Job, Queue } from 'bullmq';
import { createHmac } from 'crypto';
import Anthropic from '@anthropic-ai/sdk';
import type IORedis from 'ioredis';
import { DomainModule } from '../src/modules/domain.module';
import { AuthModule } from '../src/modules/auth/auth.module';
import { WebhookController } from '../src/modules/whatsapp/webhook.controller';
import { InboxController } from '../src/modules/inbox/inbox.controller';
import { CrmController } from '../src/modules/crm/crm.controller';
import { KnowledgeController } from '../src/modules/knowledge/knowledge.controller';
import { SandboxController } from '../src/modules/sandbox/sandbox.controller';
import { AnalyticsController } from '../src/modules/analytics/analytics.controller';
import { InboundProcessor } from '../src/modules/messaging/inbound.processor';
import { OutboundProcessor } from '../src/modules/messaging/outbound.processor';
import { AgentProcessor } from '../src/modules/ai/agent.processor';
import { LlmClient, LlmRequest, LlmResponse } from '../src/modules/ai/llm.client';
import { OutboundMedia, WhatsAppGateway } from '../src/modules/whatsapp/whatsapp.gateway';
import { WhatsAppCredentials } from '../src/modules/whatsapp/whatsapp.types';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { CryptoService } from '../src/common/crypto/crypto.service';
import { REDIS } from '../src/common/redis/redis.module';
import { QUEUES } from '../src/modules/queues/queues';
import { AccessTokenPayload } from '../src/common/auth/auth.types';

/** Doble de WhatsApp: registra lo que se habría enviado a Meta. */
export class FakeWhatsAppGateway extends WhatsAppGateway {
  sent: Array<{ to: string; body: string; kind: 'text' | 'template' | 'audio' | 'document'; mediaId?: string; filename?: string }> = [];
  uploads: Array<{ mediaId: string; size: number; mimeType: string; filename: string; data: Buffer }> = [];
  failNext: Error | null = null;
  private seq = 0;
  async sendText(_c: WhatsAppCredentials, to: string, body: string) {
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
    this.sent.push({ to, body, kind: 'text' });
    return `wamid.out.${++this.seq}`;
  }
  async sendTemplate(_c: WhatsAppCredentials, to: string, name: string) {
    this.sent.push({ to, body: name, kind: 'template' });
    return `wamid.out.${++this.seq}`;
  }
  async uploadMedia(_c: WhatsAppCredentials, data: Buffer, mimeType: string, filename: string) {
    const mediaId = `media.${this.uploads.length + 1}`;
    this.uploads.push({ mediaId, size: data.length, mimeType, filename, data });
    return mediaId;
  }
  async sendMedia(_c: WhatsAppCredentials, to: string, media: OutboundMedia) {
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
    this.sent.push({ to, body: media.caption ?? '', kind: media.kind, mediaId: media.mediaId, filename: media.filename });
    return `wamid.out.${++this.seq}`;
  }
  async downloadMedia() {
    return { data: Buffer.from('iVBORw0KGgo=', 'base64'), mimeType: 'image/png' };
  }
  async markRead() {}
}

type Step = (req: LlmRequest) => Partial<LlmResponse> & { content: LlmResponse['content'] };

/** Doble de Claude con guion: cada llamada consume un paso. Guarda las peticiones recibidas. */
export class ScriptedLlm extends LlmClient {
  enabled = true;
  requests: LlmRequest[] = [];
  steps: Step[] = [];
  async create(req: LlmRequest): Promise<LlmResponse> {
    this.requests.push(structuredClone(req));
    const step = this.steps.shift();
    if (!step) throw new Error('ScriptedLlm: no quedan pasos');
    const partial = step(req);
    const hasTool = partial.content.some((b) => b.type === 'tool_use');
    return {
      id: `msg_${this.requests.length}`,
      type: 'message',
      role: 'assistant',
      model: req.model,
      stop_reason: hasTool ? 'tool_use' : 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } as Anthropic.Beta.BetaUsage,
      ...partial,
    } as LlmResponse;
  }
}

export const text = (t: string) => ({ type: 'text', text: t, citations: null }) as Anthropic.Beta.BetaTextBlock;
export const toolUse = (name: string, input: unknown, id = `toolu_${Math.random().toString(36).slice(2)}`) =>
  ({ type: 'tool_use', id, name, input }) as Anthropic.Beta.BetaToolUseBlock;

export interface Harness {
  app: INestApplication;
  prisma: PrismaService;
  llm: ScriptedLlm;
  wa: FakeWhatsAppGateway;
  inbound: InboundProcessor;
  outbound: OutboundProcessor;
  agent: AgentProcessor;
  queues: Record<keyof typeof QUEUES, Queue>;
  jwt: JwtService;
  close(): Promise<void>;
}

export async function createHarness(): Promise<Harness> {
  const llm = new ScriptedLlm();
  const wa = new FakeWhatsAppGateway();
  const moduleRef = await Test.createTestingModule({
    imports: [DomainModule, AuthModule],
    controllers: [WebhookController, InboxController, CrmController, KnowledgeController, SandboxController, AnalyticsController],
    providers: [InboundProcessor, OutboundProcessor, AgentProcessor],
  })
    .overrideProvider(LlmClient)
    .useValue(llm)
    .overrideProvider(WhatsAppGateway)
    .useValue(wa)
    .compile();

  const app = moduleRef.createNestApplication({ rawBody: true, logger: false });
  await app.init();
  // Los processors se invocan directamente en las pruebas (determinismo): cerramos sus workers.
  const inbound = moduleRef.get(InboundProcessor);
  const outbound = moduleRef.get(OutboundProcessor);
  const agent = moduleRef.get(AgentProcessor);
  for (const p of [inbound, outbound, agent]) await p.worker?.close();

  const queues = Object.fromEntries(Object.entries(QUEUES).map(([k, name]) => [k, moduleRef.get<Queue>(getQueueToken(name))])) as Harness['queues'];
  const redis = moduleRef.get<IORedis>(REDIS);
  return {
    app,
    prisma: moduleRef.get(PrismaService),
    llm,
    wa,
    inbound,
    outbound,
    agent,
    queues,
    jwt: moduleRef.get(JwtService),
    async close() {
      await app.close();
      await redis.quit();
    },
  };
}

export async function resetData(h: Harness) {
  const tables = await h.prisma.$queryRaw<Array<{ tablename: string }>>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await h.prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(',')} CASCADE`);
  for (const q of Object.values(h.queues)) await q.obliterate({ force: true });
  h.llm.steps = [];
  h.llm.requests = [];
  h.wa.sent = [];
  h.wa.uploads = [];
}

export const APP_SECRET = 'test-app-secret-1234567890';

export async function seedTenant(h: Harness, slug: string, phoneNumberId: string) {
  const crypto = new CryptoService();
  const plan = await h.prisma.plan.upsert({
    where: { code: 'PRO' },
    create: { code: 'PRO', name: 'Pro', maxWhatsAppNumbers: 2, maxUsers: 5, maxConversationsMo: 1000, maxAiTokensMo: 10_000_000, features: ['crm', 'rag'] },
    update: {},
  });
  const tenant = await h.prisma.tenant.create({ data: { name: `Empresa ${slug}`, slug, planId: plan.id } });
  const account = await h.prisma.whatsAppAccount.create({
    data: { tenantId: tenant.id, phoneNumberId, accessTokenEnc: crypto.encrypt('EAAG-test-token'), appSecretEnc: crypto.encrypt(APP_SECRET), verifyToken: `verify-${slug}` },
  });
  await h.prisma.agentProfile.create({
    data: {
      tenantId: tenant.id,
      name: 'Agente',
      isDefault: true,
      instructions: 'Vendemos canciones personalizadas. Sé amable y concreto.',
      enabledTools: ['search_products', 'calculate_price', 'create_song_order', 'get_order_status', 'transfer_to_human', 'search_knowledge_base', 'remember_customer_fact', 'get_customer_history'],
    },
  });
  const product = await h.prisma.product.create({
    data: { tenantId: tenant.id, sku: `SONG-${slug}`, name: `Canción ${slug}`, description: 'Canción personalizada', priceCents: 2500, currency: 'USD', deliveryDays: 7 },
  });
  const user = await h.prisma.user.create({ data: { email: `owner@${slug}.test`, name: 'Owner', passwordHash: 'x' } });
  await h.prisma.membership.create({ data: { userId: user.id, tenantId: tenant.id, role: 'OWNER' } });
  const payload: AccessTokenPayload = { sub: user.id, tid: tenant.id, role: 'OWNER', sa: false };
  const token = await h.jwt.signAsync(payload, { expiresIn: 600 });
  return { tenant, account, product, user, token };
}

export function waPayload(phoneNumberId: string, messages: unknown[] = [], statuses: unknown[] = [], name = 'Ana') {
  const from = (messages[0] as { from?: string } | undefined)?.from ?? '593990000001';
  return {
    object: 'whatsapp_business_account',
    entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: phoneNumberId }, contacts: [{ wa_id: from, profile: { name } }], messages, statuses } }] }],
  };
}

let msgSeq = 0;
export function textMessage(body: string, from = '593990000001', id = `wamid.in.${Date.now()}.${++msgSeq}`) {
  return { from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } };
}

export function sign(body: string, secret = APP_SECRET) {
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
}

/** Ejecuta la cadena completa de colas en orden: entrada → agente → salida. */
export async function drain(h: Harness) {
  for (let round = 0; round < 10; round++) {
    let did = false;
    for (const [name, processor] of [
      ['inbound', h.inbound],
      ['agent', h.agent],
      ['outbound', h.outbound],
    ] as const) {
      const jobs = await h.queues[name].getJobs(['waiting', 'delayed', 'prioritized']);
      for (const job of jobs.sort((a, b) => a.timestamp - b.timestamp)) {
        await job.remove();
        await (processor as { process(j: Job): Promise<unknown> }).process(job as Job);
        did = true;
      }
    }
    if (!did) return;
  }
}

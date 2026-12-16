import request from 'supertest';
import { Job } from 'bullmq';
import { createHarness, Harness, resetData, seedTenant, sign, text, textMessage, waPayload } from './harness';

describe('Concurrencia', () => {
  let h: Harness;
  beforeAll(async () => (h = await createHarness()));
  afterAll(async () => h.close());
  beforeEach(async () => {
    await resetData(h);
    await seedTenant(h, 'a', 'PNID_A');
  });

  it('dos ejecuciones simultáneas del agente para la misma conversación producen una sola respuesta', async () => {
    const raw = JSON.stringify(waPayload('PNID_A', [textMessage('hola')]));
    await request(h.app.getHttpServer()).post('/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', sign(raw)).send(raw).expect(200);
    const [inboundJob] = await h.queues.inbound.getJobs(['waiting']);
    await h.inbound.process(inboundJob as Job);
    const conv = await h.prisma.conversation.findFirstOrThrow();

    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    h.llm.steps.push(() => ({ content: [text('Hola, ¿en qué te ayudo?')] }));
    const original = h.llm.create.bind(h.llm);
    h.llm.create = async (req) => {
      await gate;
      return original(req);
    };

    const job = { data: { tenantId: conv.tenantId, conversationId: conv.id } } as Job;
    const first = h.agent.process(job);
    await new Promise((r) => setTimeout(r, 100));
    const second = await h.agent.process(job); // el lock está tomado
    expect(second).toEqual({ status: 'locked' });
    release();
    await first;
    expect(h.llm.requests).toHaveLength(1);
    expect(await h.prisma.message.count({ where: { direction: 'OUTBOUND' } })).toBe(1);
  });

  it('webhooks concurrentes con el mismo mensaje se registran una sola vez', async () => {
    const raw = JSON.stringify(waPayload('PNID_A', [textMessage('hola', '593990000001', 'wamid.race')]));
    const send = () => request(h.app.getHttpServer()).post('/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', sign(raw)).send(raw);
    const results = await Promise.all(Array.from({ length: 8 }, send));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(await h.prisma.webhookEvent.count()).toBe(1);
  });
});

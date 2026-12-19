import request from 'supertest';
import { createHarness, drain, Harness, resetData, seedTenant, text, toolUse, waPayload, textMessage, sign } from './harness';

/** Simulador del panel: agente real (aquí, doble con guion), sin WhatsApp, aislado de los datos reales. */
describe('Simulador de conversación', () => {
  let h: Harness;
  let A: Awaited<ReturnType<typeof seedTenant>>;
  let B: Awaited<ReturnType<typeof seedTenant>>;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => h.close());
  beforeEach(async () => {
    await resetData(h);
    h.llm.enabled = true;
    A = await seedTenant(h, 'a', 'PNID_A');
    B = await seedTenant(h, 'b', 'PNID_B');
  });

  const http = () => request(h.app.getHttpServer());
  const say = (t: typeof A, msg: string) => http().post('/sandbox/messages').set('authorization', `Bearer ${t.token}`).send({ text: msg });
  const state = (t: typeof A) => http().get('/sandbox').set('authorization', `Bearer ${t.token}`).expect(200).then((r) => r.body);

  it('responde con el agente y nunca envía a WhatsApp', async () => {
    h.llm.steps.push(
      () => ({ content: [toolUse('search_products', { query: 'canción' })] }),
      (req) => {
        expect(JSON.stringify(req.messages)).toContain('¿Cuánto cuesta una canción?');
        return { content: [text('La Canción a cuesta 25.00 USD.')] };
      },
    );
    const sent = await say(A, '¿Cuánto cuesta una canción?').expect(201);
    expect(sent.body.aiWillReply).toBe(true);
    expect((await state(A)).waiting).toBe(true);
    await drain(h);

    const s = await state(A);
    expect(s.waiting).toBe(false);
    expect(s.messages.map((m: { senderType: string; text: string }) => [m.senderType, m.text])).toEqual([
      ['CONTACT', '¿Cuánto cuesta una canción?'],
      ['AI', 'La Canción a cuesta 25.00 USD.'],
    ]);
    expect(s.toolCalls).toEqual([expect.objectContaining({ toolName: 'search_products', status: 'ok', error: null })]);
    expect(h.wa.sent).toHaveLength(0);
    expect(h.wa.uploads).toHaveLength(0);
    // El uso de IA es real y se registra.
    expect(await h.prisma.aiUsage.count({ where: { tenantId: A.tenant.id } })).toBe(2);
  });

  it('lo creado en la prueba no aparece en las listas ni métricas reales y se borra al reiniciar', async () => {
    const brief = { recipient_name: 'Rosa', occasion: 'cumpleaños', genre: 'balada', story: 'Prueba' };
    h.llm.steps.push(
      () => ({ content: [toolUse('create_song_order', { sku: 'SONG-a', brief, customer_confirmation_quote: 'Sí, confirmo' })] }),
      () => ({ content: [text('¡Listo! Pedido registrado.')] }),
    );
    await say(A, 'Sí, confirmo').expect(201);
    await drain(h);
    const s = await state(A);
    expect(s.orders).toEqual([expect.objectContaining({ status: 'PENDING_PAYMENT', amountCents: 2500 })]);

    const auth = { authorization: `Bearer ${A.token}` };
    expect((await http().get('/conversations').set(auth).expect(200)).body).toHaveLength(0);
    expect((await http().get('/contacts').set(auth).expect(200)).body).toHaveLength(0);
    expect((await http().get('/orders').set(auth).expect(200)).body).toHaveLength(0);
    const pipeline = (await http().get('/pipeline').set(auth).expect(200)).body as Array<{ count: number }>;
    expect(pipeline.every((p) => p.count === 0)).toBe(true);
    const analytics = (await http().get('/analytics/overview').set(auth).expect(200)).body;
    expect(analytics.messages).toEqual({ inbound: 0, outboundAi: 0, outboundHuman: 0 });
    expect(analytics.conversations.started).toBe(0);
    expect(analytics.orders).toEqual([]);
    expect(analytics.ai.calls).toBe(2); // gasto real de IA

    await http().post('/sandbox/reset').set(auth).expect(201);
    expect(await state(A)).toMatchObject({ conversation: null, messages: [], orders: [] });
    expect(await h.prisma.order.count()).toBe(0);
    expect(await h.prisma.toolExecution.count()).toBe(0);
    expect(await h.prisma.contact.count({ where: { isSandbox: true } })).toBe(0);
    expect(await h.prisma.aiUsage.count({ where: { tenantId: A.tenant.id } })).toBe(2);
  });

  it('traspaso a humano: la IA deja de responder hasta reiniciar', async () => {
    h.llm.steps.push(
      () => ({ content: [toolUse('transfer_to_human', { reason: 'customer_request', summary: 'Pide una persona' })] }),
      () => ({ content: [text('Una persona del equipo continuará contigo.')] }),
    );
    await say(A, 'Quiero hablar con una persona').expect(201);
    await drain(h);
    expect((await state(A)).conversation).toMatchObject({ status: 'HANDOFF', aiPaused: true, handoffReason: 'customer_request' });
    const again = await say(A, '¿Hola?').expect(201);
    expect(again.body.aiWillReply).toBe(false);
    await drain(h);
    expect(h.llm.requests).toHaveLength(2);
    // El traspaso de prueba no cuenta en la analítica.
    const analytics = (await http().get('/analytics/overview').set('authorization', `Bearer ${A.token}`).expect(200)).body;
    expect(analytics.conversations.handoffs).toBe(0);
  });

  it('sin ANTHROPIC_API_KEY: lo indica y no inventa respuestas', async () => {
    h.llm.enabled = false;
    expect((await state(A)).aiConfigured).toBe(false);
    await say(A, 'hola').expect(201);
    await drain(h);
    const s = await state(A);
    expect(s.conversation.handoffReason).toBe('ai_disabled');
    expect(s.messages.at(-1).senderType).toBe('SYSTEM');
    expect(h.llm.requests).toHaveLength(0);
    expect(h.wa.sent).toHaveLength(0);
  });

  it('cada usuario y empresa tiene su propia prueba; las conversaciones reales no se mezclan', async () => {
    h.llm.steps.push(() => ({ content: [text('Hola A')] }));
    await say(A, 'soy A').expect(201);
    await drain(h);
    expect((await state(B)).messages).toEqual([]);

    // Una conversación real de WhatsApp sigue enviándose por WhatsApp.
    h.llm.steps.push(() => ({ content: [text('Hola cliente real')] }));
    const raw = JSON.stringify(waPayload('PNID_A', [textMessage('hola real')]));
    await http().post('/webhooks/whatsapp').set('content-type', 'application/json').set('x-hub-signature-256', sign(raw)).send(raw).expect(200);
    await drain(h);
    expect(h.wa.sent.map((m) => m.body)).toEqual(['Hola cliente real']);
    expect((await state(A)).messages).toHaveLength(2);
  });

  it('roles: un analista no puede usar el simulador', async () => {
    const user = await h.prisma.user.create({ data: { email: 'analyst@a.test', name: 'An', passwordHash: 'x' } });
    await h.prisma.membership.create({ data: { userId: user.id, tenantId: A.tenant.id, role: 'ANALYST' } });
    const token = await h.jwt.signAsync({ sub: user.id, tid: A.tenant.id, role: 'ANALYST', sa: false }, { expiresIn: 600 });
    await http().post('/sandbox/messages').set('authorization', `Bearer ${token}`).send({ text: 'hola' }).expect(403);
  });
});

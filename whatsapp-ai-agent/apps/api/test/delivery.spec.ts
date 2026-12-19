import { existsSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import request from 'supertest';
import { WhatsAppApiError } from '../src/modules/whatsapp/whatsapp.types';
import { createHarness, drain, Harness, resetData, seedTenant } from './harness';

/** Entrega de la canción por WhatsApp y avisos de estado del pedido. */
describe('Entrega de pedidos', () => {
  let h: Harness;
  let A: Awaited<ReturnType<typeof seedTenant>>;
  let B: Awaited<ReturnType<typeof seedTenant>>;
  const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2048, 1)]);

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => h.close());
  beforeEach(async () => {
    await resetData(h);
    A = await seedTenant(h, 'a', 'PNID_A');
    B = await seedTenant(h, 'b', 'PNID_B');
  });

  async function orderFor(t: typeof A, opts: { status?: 'PENDING_PAYMENT' | 'PAID'; lastInboundAt?: Date } = {}) {
    const contact = await h.prisma.contact.create({ data: { tenantId: t.tenant.id, waId: '593990000001', name: 'Ana' } });
    const conversation = await h.prisma.conversation.create({
      data: { tenantId: t.tenant.id, contactId: contact.id, whatsappAccountId: t.account.id, lastInboundAt: opts.lastInboundAt ?? new Date(), lastMessageAt: new Date() },
    });
    return h.prisma.order.create({
      data: {
        tenantId: t.tenant.id, code: 'ABC123', contactId: contact.id, conversationId: conversation.id, productId: t.product.id,
        status: opts.status ?? 'PENDING_PAYMENT', amountCents: 2500, currency: 'USD', brief: { recipient_name: 'Rosa' },
      },
    });
  }
  const http = () => request(h.app.getHttpServer());
  const upload = (t: typeof A, orderId: string, data: Buffer, name: string, type: string) =>
    http().post(`/orders/${orderId}/deliverable`).set('authorization', `Bearer ${t.token}`).attach('file', data, { filename: name, contentType: type });

  it('flujo completo: pago verificado con aviso, subida del MP3 y entrega como audio', async () => {
    const order = await orderFor(A);
    await upload(A, order.id, MP3, 'Canción para Rosa.mp3', 'audio/mpeg').expect(201);

    // No se entrega sin pago verificado.
    await http().post(`/orders/${order.id}/deliver`).set('authorization', `Bearer ${A.token}`).send({ as: 'audio' }).expect(400);

    const patched = await http().patch(`/orders/${order.id}`).set('authorization', `Bearer ${A.token}`).send({ status: 'PAID', notifyCustomer: true }).expect(200);
    expect(patched.body.notification).toEqual({ notified: true });
    await drain(h);
    expect(h.wa.sent.at(-1)).toMatchObject({ kind: 'text', body: '¡Recibimos tu pago del pedido ABC123! Ya empezamos a trabajar en tu Canción a. El tiempo de entrega es de 7 días.' });

    await http().post(`/orders/${order.id}/deliver`).set('authorization', `Bearer ${A.token}`).send({ as: 'audio', caption: '¡Aquí está tu canción!' }).expect(201);
    await drain(h);

    expect(h.wa.sent.slice(-2).map((m) => m.kind)).toEqual(['text', 'audio']);
    expect(h.wa.sent.at(-2)?.body).toBe('¡Aquí está tu canción!');
    expect(h.wa.uploads).toHaveLength(1);
    expect(h.wa.uploads[0]).toMatchObject({ mimeType: 'audio/mpeg', filename: 'Canción para Rosa.mp3', size: MP3.length });
    expect(h.wa.uploads[0].data.equals(MP3)).toBe(true);

    const final = await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(final.status).toBe('DELIVERED');
    expect(final.deliveredAt).not.toBeNull();
    const media = await h.prisma.message.findFirstOrThrow({ where: { type: 'audio' } });
    expect(media).toMatchObject({ status: 'sent', senderType: 'HUMAN', senderUserId: A.user.id, mediaId: 'media.1' });
    expect(await h.prisma.auditLog.count({ where: { action: 'order.delivered' } })).toBe(1);
  });

  it('documento: conserva nombre y texto; formatos no aptos para audio se rechazan como audio', async () => {
    const order = await orderFor(A, { status: 'PAID' });
    await upload(A, order.id, Buffer.alloc(1000, 2), 'master.wav', 'audio/wav').expect(201);
    await http().post(`/orders/${order.id}/deliver`).set('authorization', `Bearer ${A.token}`).send({ as: 'audio' }).expect(400);
    await http().post(`/orders/${order.id}/deliver`).set('authorization', `Bearer ${A.token}`).send({ as: 'document', caption: 'Versión final' }).expect(201);
    await drain(h);
    expect(h.wa.sent.at(-1)).toMatchObject({ kind: 'document', filename: 'master.wav', body: 'Versión final' });
  });

  it('rechaza formatos no admitidos y reemplaza el archivo anterior borrándolo del disco', async () => {
    const order = await orderFor(A, { status: 'PAID' });
    await upload(A, order.id, Buffer.from('x'), 'virus.exe', 'application/x-msdownload').expect(400);
    await upload(A, order.id, MP3, 'v1.mp3', 'audio/mpeg').expect(201);
    const first = (await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).deliverableKey!;
    const root = resolve(process.env.STORAGE_DIR!);
    expect(existsSync(join(root, first))).toBe(true);
    await upload(A, order.id, MP3, 'v2.mp3', 'audio/mpeg').expect(201);
    const second = await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(second.deliverableName).toBe('v2.mp3');
    expect(existsSync(join(root, first))).toBe(false);
    expect(existsSync(join(root, second.deliverableKey!))).toBe(true);

    // Supresión del contacto: también borra el archivo.
    await http().delete(`/contacts/${order.contactId}`).set('authorization', `Bearer ${A.token}`).expect(200);
    expect(existsSync(join(root, second.deliverableKey!))).toBe(false);
  });

  it('si falla la base de datos al reemplazar, el archivo anterior se conserva y no quedan huérfanos', async () => {
    const order = await orderFor(A, { status: 'PAID' });
    await upload(A, order.id, MP3, 'v1.mp3', 'audio/mpeg').expect(201);
    const first = (await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).deliverableKey!;
    const root = resolve(process.env.STORAGE_DIR!);
    const dir = join(root, 'tenants', A.tenant.id, 'orders', order.id);
    const spy = jest.spyOn(h.prisma.order, 'update').mockRejectedValueOnce(new Error('BD caída'));
    try {
      await upload(A, order.id, MP3, 'v2.mp3', 'audio/mpeg').expect(500);
    } finally {
      spy.mockRestore();
    }
    expect((await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).deliverableKey).toBe(first);
    expect(existsSync(join(root, first))).toBe(true);
    expect(readdirSync(dir)).toHaveLength(1);
  });

  it('ventana de 24 h cerrada: no se entrega ni se avisa, pero el cambio de estado sí se guarda', async () => {
    const order = await orderFor(A, { lastInboundAt: new Date(Date.now() - 25 * 3600_000) });
    await upload(A, order.id, MP3, 'c.mp3', 'audio/mpeg').expect(201);
    const res = await http().patch(`/orders/${order.id}`).set('authorization', `Bearer ${A.token}`).send({ status: 'PAID', notifyCustomer: true }).expect(200);
    expect(res.body).toMatchObject({ status: 'PAID', notification: { notified: false, reason: 'window_closed' } });
    const del = await http().post(`/orders/${order.id}/deliver`).set('authorization', `Bearer ${A.token}`).send({ as: 'audio' }).expect(400);
    expect(del.body.message).toContain('24 h');
    expect((await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PAID');
    await drain(h);
    expect(h.wa.sent).toHaveLength(0);
  });

  it('error temporal de Meta: el reintento reutiliza el archivo ya subido', async () => {
    const order = await orderFor(A, { status: 'PAID' });
    await upload(A, order.id, MP3, 'c.mp3', 'audio/mpeg').expect(201);
    await http().post(`/orders/${order.id}/deliver`).set('authorization', `Bearer ${A.token}`).send({ as: 'audio' }).expect(201);
    h.wa.failNext = new WhatsAppApiError('rate limit', 429, true, 130429);
    await expect(drain(h)).rejects.toThrow('rate limit');
    const msg = await h.prisma.message.findFirstOrThrow({ where: { type: 'audio' } });
    expect(msg).toMatchObject({ status: 'queued', mediaId: 'media.1' });
    await h.outbound.process({ data: { messageId: msg.id } } as never);
    expect(h.wa.uploads).toHaveLength(1);
    expect((await h.prisma.message.findUniqueOrThrow({ where: { id: msg.id } })).status).toBe('sent');
  });

  it('aislamiento: otra empresa no puede subir ni entregar el pedido', async () => {
    const order = await orderFor(A, { status: 'PAID' });
    await upload(B, order.id, MP3, 'c.mp3', 'audio/mpeg').expect(404);
    await upload(A, order.id, MP3, 'c.mp3', 'audio/mpeg').expect(201);
    await http().post(`/orders/${order.id}/deliver`).set('authorization', `Bearer ${B.token}`).send({ as: 'audio' }).expect(404);
    await drain(h);
    expect(h.wa.sent).toHaveLength(0);
  });
});

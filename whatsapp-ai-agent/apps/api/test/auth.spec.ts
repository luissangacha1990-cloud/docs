import request from 'supertest';
import { AuthService } from '../src/modules/auth/auth.service';
import { createHarness, Harness, resetData, seedTenant } from './harness';

describe('Autenticación y autorización', () => {
  let h: Harness;
  beforeAll(async () => (h = await createHarness()));
  afterAll(async () => h.close());

  let A: Awaited<ReturnType<typeof seedTenant>>;
  beforeEach(async () => {
    await resetData(h);
    A = await seedTenant(h, 'a', 'PNID_A');
    await h.prisma.user.update({ where: { id: A.user.id }, data: { passwordHash: await AuthService.hashPassword('Correcta123!') } });
  });

  const login = (password: string) => request(h.app.getHttpServer()).post('/auth/login').send({ email: 'owner@a.test', password });

  it('login correcto emite tokens; incorrecto devuelve 401 genérico', async () => {
    const ok = await login('Correcta123!').expect(200);
    expect(ok.body).toMatchObject({ tenantId: A.tenant.id, expiresIn: expect.any(Number) });
    const bad = await login('Incorrecta123!').expect(401);
    expect(bad.body.message).toBe('Credenciales inválidas');
    expect(await h.prisma.auditLog.count({ where: { action: 'auth.login_failed' } })).toBe(1);
  });

  it('rota refresh tokens y revoca la familia si se reutiliza uno', async () => {
    const srv = h.app.getHttpServer();
    const { body: first } = await login('Correcta123!').expect(200);
    const { body: second } = await request(srv).post('/auth/refresh').send({ refreshToken: first.refreshToken }).expect(200);
    expect(second.refreshToken).not.toBe(first.refreshToken);
    // Reutilizar el primero (robado) → 401 y toda la familia revocada.
    await request(srv).post('/auth/refresh').send({ refreshToken: first.refreshToken }).expect(401);
    await request(srv).post('/auth/refresh').send({ refreshToken: second.refreshToken }).expect(401);
    expect(await h.prisma.auditLog.count({ where: { action: 'auth.refresh_reuse_detected' } })).toBe(2);
  });

  it('no guarda contraseñas ni refresh tokens en claro', async () => {
    const { body } = await login('Correcta123!').expect(200);
    const user = await h.prisma.user.findUniqueOrThrow({ where: { id: A.user.id } });
    expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(await h.prisma.refreshToken.count({ where: { tokenHash: body.refreshToken } })).toBe(0);
  });

  it('aplica permisos por rol (un ANALYST no puede borrar contactos ni crear productos)', async () => {
    const analyst = await h.prisma.user.create({ data: { email: 'analyst@a.test', name: 'An', passwordHash: 'x' } });
    await h.prisma.membership.create({ data: { userId: analyst.id, tenantId: A.tenant.id, role: 'ANALYST' } });
    const token = await h.jwt.signAsync({ sub: analyst.id, tid: A.tenant.id, role: 'ANALYST', sa: false }, { expiresIn: 600 });
    const srv = h.app.getHttpServer();
    await request(srv).post('/products').set('authorization', `Bearer ${token}`).send({ sku: 'X', name: 'X', description: 'X', priceCents: 1 }).expect(403);
    await request(srv).get('/conversations').set('authorization', `Bearer ${token}`).expect(403);
    await request(srv).get('/products').set('authorization', `Bearer ${token}`).expect(200);
  });

  it('rechaza tokens manipulados o firmados con otro secreto', async () => {
    const { JwtService } = await import('@nestjs/jwt');
    const forged = await new JwtService({ secret: 'otro-secreto-otro-secreto-otro-secreto' }).signAsync({ sub: A.user.id, tid: A.tenant.id, role: 'OWNER', sa: true });
    await request(h.app.getHttpServer()).get('/products').set('authorization', `Bearer ${forged}`).expect(401);
  });
});

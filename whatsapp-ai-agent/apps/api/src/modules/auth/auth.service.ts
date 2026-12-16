import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { loadEnv } from '../../config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { AuditService } from '../../common/audit/audit.service';
import { AccessTokenPayload } from '../../common/auth/auth.types';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tenantId: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  static hashPassword(password: string) {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async login(email: string, password: string, tenantId?: string, ip?: string): Promise<TokenPair> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { memberships: true },
    });
    // Mismo mensaje para usuario inexistente o contraseña incorrecta.
    const valid = user ? await argon2.verify(user.passwordHash, password) : false;
    if (!user || !valid) {
      await this.audit.record({ actorType: 'system', action: 'auth.login_failed', metadata: { email }, ip });
      throw new UnauthorizedException('Credenciales inválidas');
    }
    const membership = tenantId ? user.memberships.find((m) => m.tenantId === tenantId) : user.memberships[0];
    if (!membership) throw new ForbiddenException('El usuario no pertenece a esa empresa');

    await this.audit.record({ tenantId: membership.tenantId, actorType: 'user', actorId: user.id, action: 'auth.login', ip });
    return this.issue(user.id, membership.tenantId, this.crypto.randomToken(16));
  }

  /** Rotación: cada refresh token se usa una vez. Reutilizar uno revocado invalida toda la familia. */
  async refresh(refreshToken: string, ip?: string): Promise<TokenPair> {
    const hash = this.crypto.sha256(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
    if (!stored) throw new UnauthorizedException('Refresh token inválido');

    if (stored.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { family: stored.family, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record({ actorType: 'system', actorId: stored.userId, action: 'auth.refresh_reuse_detected', ip });
      throw new UnauthorizedException('Sesión revocada');
    }
    if (stored.expiresAt < new Date()) throw new UnauthorizedException('Refresh token expirado');

    const [tenantId] = stored.family.split('.');
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) throw new UnauthorizedException('Refresh token ya utilizado');
    return this.issue(stored.userId, tenantId, stored.family.split('.')[1]);
  }

  async logout(refreshToken: string): Promise<void> {
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.crypto.sha256(refreshToken) } });
    if (stored) {
      await this.prisma.refreshToken.updateMany({ where: { family: stored.family, revokedAt: null }, data: { revokedAt: new Date() } });
    }
  }

  private async issue(userId: string, tenantId: string, familyId: string): Promise<TokenPair> {
    const env = loadEnv();
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { memberships: true } });
    const membership = user.memberships.find((m) => m.tenantId === tenantId);
    if (!membership) throw new ForbiddenException('Membresía no encontrada');

    const payload: AccessTokenPayload = { sub: userId, tid: tenantId, role: membership.role, sa: user.isSuperAdmin };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: env.JWT_ACCESS_TTL_SECONDS });
    const refreshToken = this.crypto.randomToken();
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.crypto.sha256(refreshToken),
        family: `${tenantId}.${familyId}`,
        expiresAt: new Date(Date.now() + env.REFRESH_TTL_DAYS * 86_400_000),
      },
    });
    return { accessToken, refreshToken, expiresIn: env.JWT_ACCESS_TTL_SECONDS, tenantId };
  }
}

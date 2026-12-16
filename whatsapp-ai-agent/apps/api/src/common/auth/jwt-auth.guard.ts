import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { AccessTokenPayload, AuthContext } from './auth.types';
import { IS_PUBLIC, ROLES } from './decorators';

/**
 * Guard global: autentica el JWT de acceso y aplica autorización por rol.
 * El tenant activo viaja firmado en el token, nunca en parámetros manipulables.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly jwt: JwtService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Token requerido');

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(header.slice(7));
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }
    const auth: AuthContext = { userId: payload.sub, tenantId: payload.tid, role: payload.role, isSuperAdmin: payload.sa };
    req.auth = auth;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    if (roles && roles.length > 0 && !auth.isSuperAdmin && !roles.includes(auth.role)) {
      throw new ForbiddenException('Permisos insuficientes');
    }
    return true;
  }
}

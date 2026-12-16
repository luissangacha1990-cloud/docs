import { Role } from '@prisma/client';

export interface AuthContext {
  userId: string;
  tenantId: string;
  role: Role;
  isSuperAdmin: boolean;
}

export interface AccessTokenPayload {
  sub: string;
  tid: string;
  role: Role;
  sa: boolean;
}

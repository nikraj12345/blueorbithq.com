import type { Role } from '@prisma/client';
import type { Request } from 'express';

/** The signed-in user, attached to every authenticated request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  managerId: string | null;
  mustChangePassword: boolean;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  sid: string;
}

export const ACCESS_COOKIE = 'ee_at';
export const REFRESH_COOKIE = 'ee_rt';
export const CLIENT_HEADER = 'x-ee-client';

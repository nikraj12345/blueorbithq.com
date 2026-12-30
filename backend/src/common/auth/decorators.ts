import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@prisma/client';
import type { AuthedRequest, AuthUser } from './auth-user';

export const IS_PUBLIC_KEY = 'auth:isPublic';
export const ROLES_KEY = 'auth:roles';
export const SKIP_CSRF_KEY = 'auth:skipCsrf';
export const ALLOW_PENDING_PASSWORD_KEY = 'auth:allowPendingPassword';

/** Route does not require a signed-in user. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restrict a route to these roles. SUPER_ADMIN is always allowed. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** For server-to-server endpoints (webhooks) that cannot send the client header. */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);

/** Route stays usable while the user must still change a temporary password. */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.user) throw new Error('CurrentUser used on a route without authentication');
  return req.user;
});

import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthedRequest } from './auth-user';
import { CLIENT_HEADER } from './auth-user';
import { SKIP_CSRF_KEY } from './decorators';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection for cookie-based auth: state-changing requests must carry a custom
 * header. Browsers never let another site add custom headers to a cross-site request
 * without a CORS preflight, which our CORS allow-list rejects.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (SAFE_METHODS.has(req.method)) return true;
    if (this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [context.getHandler(), context.getClass()]))
      return true;
    if (req.headers.authorization?.startsWith('Bearer ')) return true; // non-browser API clients
    if (req.headers[CLIENT_HEADER]) return true;
    throw new ForbiddenException('Missing client header');
  }
}

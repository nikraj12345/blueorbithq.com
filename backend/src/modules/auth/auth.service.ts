import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import type { AccessTokenPayload } from '../../common/auth/auth-user';
import type { RequestMeta } from '../../common/http/request-meta';
import { hashPassword, verifyPassword } from '../../common/security/password';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { ChangePasswordDto, LoginDto } from './dto/auth.dto';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
/** A just-rotated refresh token is still accepted briefly (parallel requests from several tabs). */
const ROTATION_GRACE_MS = 30 * 1000;

export interface IssuedTokens {
  accessToken: string;
  accessExpiresAt: Date;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const safeEqual = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  managerId: true,
  isActive: true,
  mustChangePassword: true,
  receivesMetaLeads: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  manager: { select: { id: true, name: true, role: true } },
} as const;

@Injectable()
export class AuthService {
  /** Real argon2 hash of a random value, so unknown emails cost as much as wrong passwords (no timing-based user enumeration). */
  private readonly dummyHash: Promise<string> = hashPassword(randomBytes(16).toString('hex'));

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly audit: AuditService,
  ) {}

  async login(dto: LoginDto, meta: RequestMeta): Promise<{ user: unknown; tokens: IssuedTokens }> {
    const since = new Date(Date.now() - LOCKOUT_WINDOW_MS);
    const recentFailures = await this.prisma.loginHistory.count({
      where: { email: dto.email, success: false, createdAt: { gte: since } },
    });
    if (recentFailures >= MAX_FAILED_ATTEMPTS) {
      throw new HttpException(
        { message: 'Too many failed attempts. Please try again in 15 minutes.', code: 'LOCKED_OUT' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const passwordOk = await verifyPassword(user?.passwordHash ?? (await this.dummyHash), dto.password);

    if (!user || !passwordOk || !user.isActive) {
      await this.prisma.loginHistory.create({
        data: {
          email: dto.email,
          userId: user?.id ?? null,
          success: false,
          reason: !user ? 'unknown_email' : !passwordOk ? 'wrong_password' : 'inactive',
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        },
      });
      if (user && passwordOk && !user.isActive) {
        throw new UnauthorizedException('Your account has been deactivated. Contact your admin.');
      }
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.prisma.$transaction([
      this.prisma.loginHistory.create({
        data: {
          email: dto.email,
          userId: user.id,
          success: true,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        },
      }),
      this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }),
    ]);

    const tokens = await this.createSession(user, meta);
    return { user: await this.me(user.id), tokens };
  }

  async refresh(rawToken: string | undefined, meta: RequestMeta): Promise<IssuedTokens> {
    const parsed = this.parseRefreshToken(rawToken);
    if (!parsed) throw new UnauthorizedException('Session expired');

    const session = await this.prisma.session.findUnique({
      where: { id: parsed.sessionId },
      include: { user: true },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date() || !session.user.isActive) {
      throw new UnauthorizedException('Session expired');
    }

    const presented = sha256(parsed.secret);
    const isCurrent = safeEqual(presented, session.tokenHash);
    const isRecentPrevious =
      !!session.previousTokenHash &&
      safeEqual(presented, session.previousTokenHash) &&
      !!session.rotatedAt &&
      Date.now() - session.rotatedAt.getTime() < ROTATION_GRACE_MS;

    if (!isCurrent && !isRecentPrevious) {
      // An old refresh token was replayed: treat as theft and end every session of this user.
      await this.prisma.session.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.log({
        actorId: session.userId,
        action: 'auth.refresh_token_reuse',
        entityType: 'session',
        entityId: session.id,
        ipAddress: meta.ip,
      });
      throw new UnauthorizedException('Session expired');
    }

    const secret = randomBytes(32).toString('base64url');
    const refreshExpiresAt = this.refreshExpiry();
    await this.prisma.session.update({
      where: { id: session.id },
      data: {
        previousTokenHash: session.tokenHash,
        tokenHash: sha256(secret),
        rotatedAt: new Date(),
        expiresAt: refreshExpiresAt,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });

    const access = await this.signAccessToken(session.user, session.id);
    return { ...access, refreshToken: `${session.id}.${secret}`, refreshExpiresAt };
  }

  async logout(rawToken: string | undefined): Promise<void> {
    const parsed = this.parseRefreshToken(rawToken);
    if (!parsed) return;
    await this.prisma.session.updateMany({
      where: { id: parsed.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(userId: string) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: publicUserSelect });
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    currentRefreshToken: string | undefined,
    meta: RequestMeta,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await verifyPassword(user.passwordHash, dto.currentPassword))) {
      throw new BadRequestException({ message: 'Current password is incorrect', code: 'WRONG_PASSWORD' });
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must be different from the current one');
    }
    const keepSessionId = this.parseRefreshToken(currentRefreshToken)?.sessionId;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash: await hashPassword(dto.newPassword), mustChangePassword: false },
      }),
      // Sign out every other device.
      this.prisma.session.updateMany({
        where: { userId, revokedAt: null, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.log({
      actorId: userId,
      action: 'auth.password_change',
      entityType: 'user',
      entityId: userId,
      ipAddress: meta.ip,
    });
    return this.me(userId);
  }

  // ---------------------------------------------------------------------------

  private async createSession(user: User, meta: RequestMeta): Promise<IssuedTokens> {
    const secret = randomBytes(32).toString('base64url');
    const refreshExpiresAt = this.refreshExpiry();
    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: sha256(secret),
        expiresAt: refreshExpiresAt,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    const access = await this.signAccessToken(user, session.id);
    return { ...access, refreshToken: `${session.id}.${secret}`, refreshExpiresAt };
  }

  private async signAccessToken(user: Pick<User, 'id' | 'role'>, sessionId: string) {
    const ttl = this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
    const payload: AccessTokenPayload = { sub: user.id, role: user.role, sid: sessionId };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: ttl });
    return { accessToken, accessExpiresAt: new Date(Date.now() + ttl * 1000) };
  }

  private refreshExpiry(): Date {
    const days = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  private parseRefreshToken(raw: string | undefined): { sessionId: string; secret: string } | null {
    if (!raw) return null;
    const dot = raw.indexOf('.');
    if (dot <= 0) return null;
    const sessionId = raw.slice(0, dot);
    const secret = raw.slice(dot + 1);
    if (!/^[0-9a-f-]{36}$/i.test(sessionId) || !secret) return null;
    return { sessionId, secret };
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LeadActivityType, LeadStatus, type Prisma, Role } from '@prisma/client';
import {
  LEAD_OWNER_ROLES,
  allowedManagerRoles,
  isAdminLike,
  manageableRoles,
} from '../../common/access/access-policy';
import type { AuthUser } from '../../common/auth/auth-user';
import { type PaginationQueryDto, paginate, skipTake } from '../../common/dto/pagination.dto';
import type { RequestMeta } from '../../common/http/request-meta';
import { hashPassword } from '../../common/security/password';
import { normalizePhoneOrThrow } from '../../common/utils/phone';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService, diff } from '../audit/audit.service';
import { publicUserSelect } from '../auth/auth.service';
import type {
  CreateUserDto,
  DeactivateUserDto,
  ListUsersQuery,
  ResetPasswordDto,
  UpdateUserDto,
} from './dto/user.dto';

const OPEN_LEAD: Prisma.LeadWhereInput = {
  deletedAt: null,
  status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
};

const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  TEAM_LEAD: 'Team Lead',
  SALES: 'Sales Representative',
  ACCOUNTS: 'Accounts',
};

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Who the actor can see in the Team screen. */
  private visibility(actor: AuthUser): Prisma.UserWhereInput {
    if (isAdminLike(actor)) return {};
    if (actor.role === Role.TEAM_LEAD) return { OR: [{ id: actor.id }, { managerId: actor.id }] };
    return { id: actor.id };
  }

  async list(actor: AuthUser, q: ListUsersQuery) {
    const where: Prisma.UserWhereInput = {
      AND: [
        this.visibility(actor),
        q.role ? { role: q.role } : {},
        q.managerId ? { managerId: q.managerId } : {},
        q.isActive !== undefined ? { isActive: q.isActive } : {},
        q.q
          ? {
              OR: [
                { name: { contains: q.q, mode: 'insensitive' } },
                { email: { contains: q.q, mode: 'insensitive' } },
                { phone: { contains: q.q } },
              ],
            }
          : {},
      ],
    };
    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: { ...publicUserSelect, _count: { select: { reports: { where: { isActive: true } } } } },
        orderBy: [{ isActive: 'desc' }, { role: 'asc' }, { name: 'asc' }],
        ...skipTake(q),
      }),
      this.prisma.user.count({ where }),
    ]);

    // Open lead counts per user, for the team overview.
    const counts = await this.prisma.lead.groupBy({
      by: ['ownerId'],
      where: { ...OPEN_LEAD, ownerId: { in: users.map((u) => u.id) } },
      _count: { _all: true },
    });
    const openLeads = new Map(counts.map((c) => [c.ownerId, c._count._all]));

    const items = users.map(({ _count, ...u }) => ({
      ...u,
      activeReports: _count.reports,
      openLeads: openLeads.get(u.id) ?? 0,
    }));
    return paginate(items, total, q);
  }

  /** Users the actor may assign leads to (for dropdowns). */
  async assignable(actor: AuthUser) {
    let where: Prisma.UserWhereInput;
    if (isAdminLike(actor)) where = { role: { in: LEAD_OWNER_ROLES } };
    else if (actor.role === Role.TEAM_LEAD)
      where = { OR: [{ id: actor.id }, { managerId: actor.id, role: Role.SALES }] };
    else if (actor.role === Role.SALES) where = { id: actor.id };
    else return [];

    return this.prisma.user.findMany({
      where: { AND: [where, { isActive: true }] },
      select: {
        id: true,
        name: true,
        role: true,
        managerId: true,
        manager: { select: { id: true, name: true } },
      },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
  }

  /** Active users who can be a manager for the given role (for the user form). */
  async managerOptions(role: Role) {
    const roles = allowedManagerRoles(role);
    if (roles.length === 0) return [];
    return this.prisma.user.findMany({
      where: { role: { in: roles }, isActive: true },
      select: { id: true, name: true, role: true },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
  }

  async get(actor: AuthUser, id: string) {
    const user = await this.prisma.user.findFirst({
      where: { AND: [{ id }, this.visibility(actor)] },
      select: {
        ...publicUserSelect,
        reports: { select: { id: true, name: true, role: true, isActive: true }, orderBy: { name: 'asc' } },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    const [openLeads, wonLeads, customers] = await this.prisma.$transaction([
      this.prisma.lead.count({ where: { ...OPEN_LEAD, ownerId: id } }),
      this.prisma.lead.count({ where: { deletedAt: null, ownerId: id, status: LeadStatus.WON } }),
      this.prisma.customer.count({ where: { deletedAt: null, ownerId: id } }),
    ]);
    return { ...user, stats: { openLeads, wonLeads, customers } };
  }

  async create(actor: AuthUser, dto: CreateUserDto, meta: RequestMeta) {
    this.assertCanManageRole(actor, dto.role);
    const managerId = await this.validateManager(dto.role, dto.managerId ?? null);
    const phone = dto.phone ? normalizePhoneOrThrow(dto.phone) : null;

    const exists = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } });
    if (exists)
      throw new ConflictException({ message: 'A user with this email already exists', code: 'EMAIL_TAKEN' });

    const user = await this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        phone,
        role: dto.role,
        managerId,
        passwordHash: await hashPassword(dto.password),
        mustChangePassword: true,
        receivesMetaLeads: dto.receivesMetaLeads ?? dto.role === Role.SALES,
      },
      select: publicUserSelect,
    });
    await this.audit.log({
      actorId: actor.id,
      action: 'user.create',
      entityType: 'user',
      entityId: user.id,
      changes: { name: user.name, email: user.email, role: user.role, managerId },
      ipAddress: meta.ip,
    });
    return user;
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto, meta: RequestMeta) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      include: { _count: { select: { reports: { where: { isActive: true } } } } },
    });
    if (!target) throw new NotFoundException('User not found');
    this.assertCanManageRole(actor, target.role);

    const nextRole = dto.role ?? target.role;
    if (dto.role && dto.role !== target.role) {
      if (target.id === actor.id) throw new ForbiddenException('You cannot change your own role');
      this.assertCanManageRole(actor, dto.role);
      if (target.role === Role.TEAM_LEAD && target._count.reports > 0) {
        throw new ConflictException({
          message: `This team lead still has ${target._count.reports} sales person(s). Move them to another team lead first.`,
          code: 'HAS_REPORTS',
        });
      }
      if (LEAD_OWNER_ROLES.includes(target.role) && !LEAD_OWNER_ROLES.includes(dto.role)) {
        const open = await this.prisma.lead.count({ where: { ...OPEN_LEAD, ownerId: id } });
        if (open > 0) {
          throw new ConflictException({
            message: `This user owns ${open} open lead(s). Reassign them before changing the role.`,
            code: 'HAS_OPEN_LEADS',
          });
        }
      }
    }

    const managerChanged = dto.managerId !== undefined || nextRole !== target.role;
    const managerId = managerChanged
      ? await this.validateManager(
          nextRole,
          dto.managerId !== undefined ? dto.managerId : target.managerId,
          id,
        )
      : target.managerId;

    if (dto.email && dto.email !== target.email) {
      const taken = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } });
      if (taken)
        throw new ConflictException({
          message: 'A user with this email already exists',
          code: 'EMAIL_TAKEN',
        });
    }

    const data = {
      name: dto.name ?? target.name,
      email: dto.email ?? target.email,
      phone: dto.phone !== undefined ? (dto.phone ? normalizePhoneOrThrow(dto.phone) : null) : target.phone,
      role: nextRole,
      managerId,
      receivesMetaLeads: dto.receivesMetaLeads ?? target.receivesMetaLeads,
    };
    const updated = await this.prisma.user.update({ where: { id }, data, select: publicUserSelect });
    const changes = diff(target as unknown as Record<string, unknown>, data);
    if (Object.keys(changes).length) {
      await this.audit.log({
        actorId: actor.id,
        action: 'user.update',
        entityType: 'user',
        entityId: id,
        changes: changes as Prisma.InputJsonValue,
        ipAddress: meta.ip,
      });
    }
    return updated;
  }

  async resetPassword(actor: AuthUser, id: string, dto: ResetPasswordDto, meta: RequestMeta) {
    const target = await this.prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
    if (!target) throw new NotFoundException('User not found');
    this.assertCanManageRole(actor, target.role);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { passwordHash: await hashPassword(dto.password), mustChangePassword: true },
      }),
      this.prisma.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.log({
      actorId: actor.id,
      action: 'user.reset_password',
      entityType: 'user',
      entityId: id,
      ipAddress: meta.ip,
    });
    return { ok: true };
  }

  async deactivate(actor: AuthUser, id: string, dto: DeactivateUserDto, meta: RequestMeta) {
    if (id === actor.id) throw new BadRequestException('You cannot deactivate your own account');
    const target = await this.prisma.user.findUnique({
      where: { id },
      include: { _count: { select: { reports: { where: { isActive: true } } } } },
    });
    if (!target) throw new NotFoundException('User not found');
    if (!target.isActive)
      return this.prisma.user.findUniqueOrThrow({ where: { id }, select: publicUserSelect });
    this.assertCanManageRole(actor, target.role);

    if (target._count.reports > 0) {
      throw new ConflictException({
        message: `${target.name} still manages ${target._count.reports} active user(s). Move them to another manager first.`,
        code: 'HAS_REPORTS',
      });
    }

    const [openLeadIds, customerCount] = await Promise.all([
      this.prisma.lead.findMany({ where: { ...OPEN_LEAD, ownerId: id }, select: { id: true } }),
      this.prisma.customer.count({ where: { deletedAt: null, ownerId: id } }),
    ]);

    let reassignTo: { id: string; name: string } | null = null;
    if (openLeadIds.length > 0 || customerCount > 0) {
      if (!dto.reassignToId) {
        throw new ConflictException({
          message: `${target.name} has ${openLeadIds.length} open lead(s) and ${customerCount} customer(s). Choose who should take them over.`,
          code: 'REASSIGN_REQUIRED',
          details: { openLeads: openLeadIds.length, customers: customerCount },
        });
      }
      const candidate = await this.prisma.user.findUnique({
        where: { id: dto.reassignToId },
        select: { id: true, name: true, role: true, isActive: true },
      });
      if (
        !candidate ||
        !candidate.isActive ||
        candidate.id === id ||
        !LEAD_OWNER_ROLES.includes(candidate.role)
      ) {
        throw new BadRequestException('Choose an active team lead or sales person to take over');
      }
      reassignTo = { id: candidate.id, name: candidate.name };
    }

    await this.prisma.$transaction(async (tx) => {
      if (reassignTo) {
        const now = new Date();
        await tx.lead.updateMany({
          where: { id: { in: openLeadIds.map((l) => l.id) } },
          data: { ownerId: reassignTo.id, assignedAt: now },
        });
        await tx.leadActivity.createMany({
          data: openLeadIds.map((l) => ({
            leadId: l.id,
            type: LeadActivityType.ASSIGNED,
            actorId: actor.id,
            content: `Reassigned from ${target.name} (deactivated) to ${reassignTo.name}`,
            metadata: {
              fromId: target.id,
              fromName: target.name,
              toId: reassignTo.id,
              toName: reassignTo.name,
            },
          })),
        });
        await tx.customer.updateMany({
          where: { deletedAt: null, ownerId: id },
          data: { ownerId: reassignTo.id },
        });
      }
      await tx.user.update({ where: { id }, data: { isActive: false, receivesMetaLeads: false } });
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.log(
        {
          actorId: actor.id,
          action: 'user.deactivate',
          entityType: 'user',
          entityId: id,
          changes: {
            reassignedTo: reassignTo?.id ?? null,
            leads: openLeadIds.length,
            customers: customerCount,
          },
          ipAddress: meta.ip,
        },
        tx,
      );
    });
    return this.prisma.user.findUniqueOrThrow({ where: { id }, select: publicUserSelect });
  }

  async activate(actor: AuthUser, id: string, meta: RequestMeta) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, managerId: true },
    });
    if (!target) throw new NotFoundException('User not found');
    this.assertCanManageRole(actor, target.role);
    await this.validateManager(target.role, target.managerId, id);
    const user = await this.prisma.user.update({
      where: { id },
      data: { isActive: true },
      select: publicUserSelect,
    });
    await this.audit.log({
      actorId: actor.id,
      action: 'user.activate',
      entityType: 'user',
      entityId: id,
      ipAddress: meta.ip,
    });
    return user;
  }

  async loginHistory(actor: AuthUser, id: string, q: PaginationQueryDto) {
    await this.get(actor, id); // visibility check
    const where = { userId: id };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.loginHistory.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.loginHistory.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  // ---------------------------------------------------------------------------

  private assertCanManageRole(actor: AuthUser, role: Role): void {
    if (!manageableRoles(actor).includes(role)) {
      throw new ForbiddenException(`You cannot manage ${ROLE_LABEL[role]} accounts`);
    }
  }

  /** Enforces the reporting line: SALES -> TEAM_LEAD, TEAM_LEAD/ACCOUNTS -> ADMIN, ADMIN -> SUPER_ADMIN. */
  private async validateManager(
    role: Role,
    managerId: string | null,
    selfId?: string,
  ): Promise<string | null> {
    const allowed = allowedManagerRoles(role);
    if (role === Role.SUPER_ADMIN) return null;
    if (!managerId) {
      if (role === Role.SALES) {
        throw new BadRequestException({
          message: 'A sales person must report to a team lead',
          code: 'MANAGER_REQUIRED',
        });
      }
      return null;
    }
    if (managerId === selfId) throw new BadRequestException('A user cannot report to themselves');
    const manager = await this.prisma.user.findUnique({
      where: { id: managerId },
      select: { role: true, isActive: true },
    });
    if (!manager || !manager.isActive)
      throw new BadRequestException('Selected manager is not an active user');
    if (!allowed.includes(manager.role)) {
      throw new BadRequestException({
        message: `A ${ROLE_LABEL[role]} must report to: ${allowed.map((r) => ROLE_LABEL[r]).join(' or ')}`,
        code: 'INVALID_MANAGER',
      });
    }
    return managerId;
  }
}

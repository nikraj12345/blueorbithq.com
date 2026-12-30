import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Prisma, Role } from '@prisma/client';
import { canAssignLeadTo, customerScope, isAdminLike, leadScope } from '../../common/access/access-policy';
import type { AuthUser } from '../../common/auth/auth-user';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import type { RequestMeta } from '../../common/http/request-meta';
import { normalizePhoneOrThrow, phoneSearchDigits } from '../../common/utils/phone';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService, diff } from '../audit/audit.service';
import type { CreateCustomerDto, ListCustomersQuery, UpdateCustomerDto } from './dto/customer.dto';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser, q: ListCustomersQuery) {
    const and: Prisma.CustomerWhereInput[] = [customerScope(actor), { deletedAt: null }];
    if (q.q) {
      const digits = phoneSearchDigits(q.q);
      and.push({
        OR: [
          { name: { contains: q.q, mode: 'insensitive' } },
          { email: { contains: q.q, mode: 'insensitive' } },
          ...(digits ? [{ phone: { contains: digits } }] : []),
        ],
      });
    }
    if (q.type) and.push({ types: { has: q.type } });
    if (q.ownerId) and.push({ ownerId: q.ownerId });
    const where = { AND: and };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        include: {
          owner: { select: { id: true, name: true } },
          _count: { select: { leads: { where: { deletedAt: null } } } },
        },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.customer.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  async get(actor: AuthUser, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { AND: [{ id, deletedAt: null }, customerScope(actor)] },
      include: {
        owner: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const leads =
      actor.role === Role.ACCOUNTS
        ? []
        : await this.prisma.lead.findMany({
            where: { AND: [{ customerId: id, deletedAt: null }, leadScope(actor)] },
            select: {
              id: true,
              status: true,
              source: true,
              requirement: true,
              configuration: true,
              createdAt: true,
              owner: { select: { id: true, name: true } },
              interestedProperty: { select: { id: true, number: true, title: true } },
            },
            orderBy: { createdAt: 'desc' },
          });
    return { ...customer, leads };
  }

  async create(actor: AuthUser, dto: CreateCustomerDto, meta: RequestMeta) {
    if (actor.role === Role.ACCOUNTS) throw new ForbiddenException('Accounts cannot add customers');
    const phone = normalizePhoneOrThrow(dto.phone);
    const existing = await this.prisma.customer.findFirst({
      where: { phone, deletedAt: null },
      select: { id: true, owner: { select: { name: true } } },
    });
    if (existing) {
      throw new ConflictException({
        message: `A customer with this number already exists (owner: ${existing.owner?.name ?? 'unassigned'})`,
        code: 'DUPLICATE_CUSTOMER',
      });
    }
    this.assertBudget(dto.budgetMin, dto.budgetMax);
    const ownerId = await this.resolveOwner(actor, dto.ownerId);

    const customer = await this.prisma.customer.create({
      data: {
        ...dto,
        phone,
        alternatePhone: dto.alternatePhone
          ? normalizePhoneOrThrow(dto.alternatePhone, 'alternate phone')
          : null,
        preferredLocations: dto.preferredLocations ?? [],
        preferredPropertyTypes: dto.preferredPropertyTypes ?? [],
        ownerId,
        createdById: actor.id,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      action: 'customer.create',
      entityType: 'customer',
      entityId: customer.id,
      ipAddress: meta.ip,
    });
    return this.get(actor, customer.id);
  }

  async update(actor: AuthUser, id: string, dto: UpdateCustomerDto, meta: RequestMeta) {
    if (actor.role === Role.ACCOUNTS) throw new ForbiddenException('Accounts cannot edit customers');
    const current = await this.get(actor, id);
    const data: Prisma.CustomerUncheckedUpdateInput = { ...dto };

    if (dto.phone !== undefined) {
      const phone = normalizePhoneOrThrow(dto.phone);
      if (phone !== current.phone) {
        const taken = await this.prisma.customer.count({
          where: { phone, deletedAt: null, id: { not: id } },
        });
        if (taken)
          throw new ConflictException({
            message: 'Another customer already uses this number',
            code: 'DUPLICATE_CUSTOMER',
          });
      }
      data.phone = phone;
    }
    if (dto.alternatePhone !== undefined) {
      data.alternatePhone = dto.alternatePhone
        ? normalizePhoneOrThrow(dto.alternatePhone, 'alternate phone')
        : null;
    }
    if (dto.ownerId !== undefined && dto.ownerId !== current.ownerId) {
      data.ownerId = await this.resolveOwner(actor, dto.ownerId);
    }
    this.assertBudget(
      dto.budgetMin ?? current.budgetMin ?? undefined,
      dto.budgetMax ?? current.budgetMax ?? undefined,
    );

    await this.prisma.customer.update({ where: { id }, data });
    const changes = diff(current as unknown as Record<string, unknown>, data as Record<string, unknown>);
    if (Object.keys(changes).length) {
      await this.audit.log({
        actorId: actor.id,
        action: 'customer.update',
        entityType: 'customer',
        entityId: id,
        changes: changes as Prisma.InputJsonValue,
        ipAddress: meta.ip,
      });
    }
    return this.get(actor, id);
  }

  async remove(actor: AuthUser, id: string, meta: RequestMeta) {
    if (!isAdminLike(actor)) throw new ForbiddenException('Only admins can delete customers');
    await this.get(actor, id);
    await this.prisma.customer.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({
      actorId: actor.id,
      action: 'customer.delete',
      entityType: 'customer',
      entityId: id,
      ipAddress: meta.ip,
    });
  }

  private async resolveOwner(actor: AuthUser, requested?: string): Promise<string | null> {
    if (actor.role === Role.SALES) return actor.id;
    const targetId = requested ?? (actor.role === Role.TEAM_LEAD ? actor.id : undefined);
    if (!targetId) return null;
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, role: true, managerId: true, isActive: true },
    });
    if (!target || !target.isActive) throw new BadRequestException('Selected owner is not active');
    if (!canAssignLeadTo(actor, target))
      throw new ForbiddenException('You can only assign customers within your own team');
    return target.id;
  }

  private assertBudget(min?: number | null, max?: number | null) {
    if (min != null && max != null && min > max) {
      throw new BadRequestException('Minimum budget cannot be more than maximum budget');
    }
  }
}

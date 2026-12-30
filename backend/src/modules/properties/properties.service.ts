import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { type Prisma, Role } from '@prisma/client';
import { isAdminLike } from '../../common/access/access-policy';
import type { AuthUser } from '../../common/auth/auth-user';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import type { RequestMeta } from '../../common/http/request-meta';
import { normalizePhoneOrThrow } from '../../common/utils/phone';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService, diff } from '../audit/audit.service';
import type { CreatePropertyDto, ListPropertiesQuery, UpdatePropertyDto } from './dto/property.dto';

/**
 * Inventory is shared: every internal user can see all properties so any agent can pitch them.
 * Owner contact details are hidden from roles that do not need them.
 */
@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser, q: ListPropertiesQuery) {
    const and: Prisma.PropertyWhereInput[] = [{ deletedAt: null }];
    if (q.q) {
      const n = Number(q.q.replace(/^EP-?/i, ''));
      and.push({
        OR: [
          { title: { contains: q.q, mode: 'insensitive' } },
          { locality: { contains: q.q, mode: 'insensitive' } },
          { projectName: { contains: q.q, mode: 'insensitive' } },
          { ownerName: { contains: q.q, mode: 'insensitive' } },
          ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : []),
        ],
      });
    }
    if (q.listingType) and.push({ listingType: q.listingType });
    if (q.propertyType) and.push({ propertyType: q.propertyType });
    if (q.status) and.push({ status: q.status });
    if (q.city) and.push({ city: { equals: q.city, mode: 'insensitive' } });
    if (q.minPrice !== undefined || q.maxPrice !== undefined)
      and.push({ price: { gte: q.minPrice, lte: q.maxPrice } });
    if (q.bhk !== undefined) and.push({ bhk: q.bhk });
    if (q.assignedToId) and.push({ assignedToId: q.assignedToId });
    if (q.isPublished !== undefined) and.push({ isPublished: q.isPublished });
    const where = { AND: and };

    const orderBy: Prisma.PropertyOrderByWithRelationInput =
      q.sort === 'priceAsc'
        ? { price: 'asc' }
        : q.sort === 'priceDesc'
          ? { price: 'desc' }
          : { createdAt: 'desc' };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.property.findMany({
        where,
        orderBy,
        include: { assignedTo: { select: { id: true, name: true } } },
        ...skipTake(q),
      }),
      this.prisma.property.count({ where }),
    ]);
    return paginate(
      items.map((p) => this.present(actor, p)),
      total,
      q,
    );
  }

  async cities() {
    const rows = await this.prisma.property.findMany({
      where: { deletedAt: null },
      distinct: ['city'],
      select: { city: true },
      orderBy: { city: 'asc' },
    });
    return rows.map((r) => r.city);
  }

  async get(actor: AuthUser, id: string) {
    const property = await this.prisma.property.findFirst({
      where: { id, deletedAt: null },
      include: {
        assignedTo: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
        priceHistory: {
          orderBy: { createdAt: 'desc' },
          include: { changedBy: { select: { id: true, name: true } } },
        },
      },
    });
    if (!property) throw new NotFoundException('Property not found');
    const interestedLeads = await this.prisma.lead.count({
      where: { interestedPropertyId: id, deletedAt: null },
    });
    return { ...this.present(actor, property), interestedLeads, canEdit: this.canEdit(actor, property) };
  }

  async create(actor: AuthUser, dto: CreatePropertyDto, meta: RequestMeta) {
    if (actor.role === Role.ACCOUNTS) throw new ForbiddenException('Accounts cannot add properties');
    const assignedToId = await this.resolveAssignee(
      actor,
      dto.assignedToId ?? (actor.role === Role.SALES ? actor.id : null),
    );

    const property = await this.prisma.$transaction(async (tx) => {
      const created = await tx.property.create({
        data: {
          ...dto,
          features: dto.features ?? [],
          ownerPhone: normalizePhoneOrThrow(dto.ownerPhone, 'owner phone'),
          assignedToId,
          createdById: actor.id,
        },
      });
      await tx.propertyPriceHistory.create({
        data: { propertyId: created.id, oldPrice: null, newPrice: created.price, changedById: actor.id },
      });
      await this.audit.log(
        {
          actorId: actor.id,
          action: 'property.create',
          entityType: 'property',
          entityId: created.id,
          ipAddress: meta.ip,
        },
        tx,
      );
      return created;
    });
    return this.get(actor, property.id);
  }

  async update(actor: AuthUser, id: string, dto: UpdatePropertyDto, meta: RequestMeta) {
    const current = await this.prisma.property.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw new NotFoundException('Property not found');
    if (!this.canEdit(actor, current))
      throw new ForbiddenException('You can only edit properties assigned to you');

    const data: Prisma.PropertyUncheckedUpdateInput = { ...dto };
    if (dto.ownerPhone !== undefined) data.ownerPhone = normalizePhoneOrThrow(dto.ownerPhone, 'owner phone');
    if (dto.assignedToId !== undefined && dto.assignedToId !== current.assignedToId) {
      if (actor.role === Role.SALES)
        throw new ForbiddenException('Only team leads and admins can reassign properties');
      data.assignedToId = await this.resolveAssignee(actor, dto.assignedToId);
    }
    if ((dto.isPublished !== undefined || dto.isFeatured !== undefined) && !isAdminLike(actor)) {
      throw new ForbiddenException('Only admins can publish or feature properties on the website');
    }

    const changes = diff(current as unknown as Record<string, unknown>, data as Record<string, unknown>);
    if (Object.keys(changes).length === 0) return this.get(actor, id);

    await this.prisma.$transaction(async (tx) => {
      await tx.property.update({ where: { id }, data });
      if (dto.price !== undefined && dto.price !== current.price) {
        await tx.propertyPriceHistory.create({
          data: { propertyId: id, oldPrice: current.price, newPrice: dto.price, changedById: actor.id },
        });
      }
      await this.audit.log(
        {
          actorId: actor.id,
          action:
            dto.price !== undefined && dto.price !== current.price
              ? 'property.update_price'
              : 'property.update',
          entityType: 'property',
          entityId: id,
          changes: changes as Prisma.InputJsonValue,
          ipAddress: meta.ip,
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  async remove(actor: AuthUser, id: string, meta: RequestMeta) {
    if (!isAdminLike(actor)) throw new ForbiddenException('Only admins can delete properties');
    const found = await this.prisma.property.count({ where: { id, deletedAt: null } });
    if (!found) throw new NotFoundException('Property not found');
    await this.prisma.property.update({ where: { id }, data: { deletedAt: new Date(), isPublished: false } });
    await this.audit.log({
      actorId: actor.id,
      action: 'property.delete',
      entityType: 'property',
      entityId: id,
      ipAddress: meta.ip,
    });
  }

  // ---------------------------------------------------------------------------

  private canEdit(actor: AuthUser, p: { assignedToId: string | null; createdById: string | null }): boolean {
    if (isAdminLike(actor) || actor.role === Role.TEAM_LEAD) return true;
    if (actor.role === Role.SALES) return p.assignedToId === actor.id || p.createdById === actor.id;
    return false;
  }

  /** Owner contact details are visible to everyone except Accounts. */
  private present<T extends { ownerPhone: string; ownerEmail: string | null; number: number }>(
    actor: AuthUser,
    p: T,
  ) {
    const code = `EP-${String(p.number).padStart(5, '0')}`;
    if (actor.role === Role.ACCOUNTS)
      return { ...p, code, ownerPhone: maskPhone(p.ownerPhone), ownerEmail: null };
    return { ...p, code };
  }

  private async resolveAssignee(actor: AuthUser, id: string | null | undefined): Promise<string | null> {
    if (!id) return null;
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, managerId: true, isActive: true },
    });
    if (!user || !user.isActive) throw new BadRequestException('Selected user is not active');
    if (user.role !== Role.SALES && user.role !== Role.TEAM_LEAD) {
      throw new BadRequestException('Properties can only be assigned to team leads or sales persons');
    }
    if (actor.role === Role.TEAM_LEAD && user.id !== actor.id && user.managerId !== actor.id) {
      throw new ForbiddenException('You can only assign properties within your own team');
    }
    if (actor.role === Role.SALES && user.id !== actor.id)
      throw new ForbiddenException('You can only assign properties to yourself');
    return user.id;
  }
}

function maskPhone(phone: string): string {
  return phone.length > 4 ? `${'•'.repeat(phone.length - 4)}${phone.slice(-4)}` : phone;
}

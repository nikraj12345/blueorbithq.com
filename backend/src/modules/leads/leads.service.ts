import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationsService } from '../notifications/notifications.service';
import { CustomerType, LeadActivityType, LeadStatus, Prisma, Requirement, Role } from '@prisma/client';
import { canAssignLeadTo, isAdminLike, leadScope } from '../../common/access/access-policy';
import type { AuthUser } from '../../common/auth/auth-user';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import type { RequestMeta } from '../../common/http/request-meta';
import { normalizePhone, normalizePhoneOrThrow, phoneSearchDigits } from '../../common/utils/phone';
import { endOfIstDay, startOfIstDay } from '../../common/utils/time';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService, diff } from '../audit/audit.service';
import type {
  AddLeadActivityDto,
  AssignLeadDto,
  BulkAssignLeadsDto,
  ChangeLeadStatusDto,
  CreateLeadDto,
  ListLeadsQuery,
  SetFollowUpDto,
  UpdateLeadDto,
} from './dto/lead.dto';

export const CLOSED_STATUSES: LeadStatus[] = [LeadStatus.WON, LeadStatus.LOST];
const CONTACT_TYPES: LeadActivityType[] = [
  LeadActivityType.CALL,
  LeadActivityType.WHATSAPP,
  LeadActivityType.EMAIL,
  LeadActivityType.MEETING,
];

const ownerSelect = { select: { id: true, name: true, role: true } } as const;

const listSelect = {
  id: true,
  name: true,
  phone: true,
  email: true,
  city: true,
  location: true,
  requirement: true,
  propertyType: true,
  configuration: true,
  budgetMin: true,
  budgetMax: true,
  source: true,
  status: true,
  temperature: true,
  nextFollowUpAt: true,
  firstContactedAt: true,
  lastContactedAt: true,
  assignedAt: true,
  metaLeadgenId: true,
  metaPageId: true,
  metaFormId: true,
  metaFormName: true,
  metaCampaignId: true,
  metaCampaignName: true,
  metaAdsetId: true,
  metaAdsetName: true,
  metaAdId: true,
  metaAdName: true,
  metaPlatform: true,
  metaIsOrganic: true,
  metaAnswers: true,
  consentAt: true,
  createdAt: true,
  updatedAt: true,
  owner: ownerSelect,
} satisfies Prisma.LeadSelect;

type Db = PrismaService | Prisma.TransactionClient;

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Queries
  // ---------------------------------------------------------------------------

  buildListWhere(actor: AuthUser, q: ListLeadsQuery): Prisma.LeadWhereInput {
    const and: Prisma.LeadWhereInput[] = [leadScope(actor), { deletedAt: null }];
    const now = new Date();

    if (q.q) {
      const digits = phoneSearchDigits(q.q);
      and.push({
        OR: [
          { name: { contains: q.q, mode: 'insensitive' } },
          { email: { contains: q.q, mode: 'insensitive' } },
          { location: { contains: q.q, mode: 'insensitive' } },
          ...(digits ? [{ phone: { contains: digits } }, { alternatePhone: { contains: digits } }] : []),
        ],
      });
    }
    if (q.status) and.push({ status: q.status });
    if (q.stage === 'open') and.push({ status: { notIn: CLOSED_STATUSES } });
    if (q.stage === 'closed') and.push({ status: { in: CLOSED_STATUSES } });
    if (q.source) and.push({ source: q.source });
    if (q.temperature) and.push({ temperature: q.temperature });
    if (q.ownerId) and.push({ ownerId: q.ownerId === 'unassigned' ? null : q.ownerId });
    if (q.campaign) and.push({ metaCampaignName: { contains: q.campaign, mode: 'insensitive' } });
    if (q.createdFrom || q.createdTo) and.push({ createdAt: { gte: q.createdFrom, lte: q.createdTo } });

    switch (q.followUp) {
      case 'today':
        and.push({ nextFollowUpAt: { gte: startOfIstDay(now), lte: endOfIstDay(now) } });
        break;
      case 'overdue':
        and.push({ nextFollowUpAt: { lt: now }, status: { notIn: CLOSED_STATUSES } });
        break;
      case 'upcoming':
        and.push({ nextFollowUpAt: { gt: now } });
        break;
      case 'none':
        and.push({ nextFollowUpAt: null, status: { notIn: CLOSED_STATUSES } });
        break;
    }
    return { AND: and };
  }

  private orderBy(sort: ListLeadsQuery['sort']): Prisma.LeadOrderByWithRelationInput[] {
    switch (sort) {
      case 'oldest':
        return [{ createdAt: 'asc' }];
      case 'followUp':
        return [{ nextFollowUpAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }];
      case 'updated':
        return [{ updatedAt: 'desc' }];
      default:
        return [{ createdAt: 'desc' }];
    }
  }

  async list(actor: AuthUser, q: ListLeadsQuery) {
    const where = this.buildListWhere(actor, q);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.lead.findMany({ where, select: listSelect, orderBy: this.orderBy(q.sort), ...skipTake(q) }),
      this.prisma.lead.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  /** Counts for the quick-filter tabs on the leads screen. */
  async counts(actor: AuthUser) {
    const base: Prisma.LeadWhereInput = { AND: [leadScope(actor), { deletedAt: null }] };
    const now = new Date();
    const open = { status: { notIn: CLOSED_STATUSES } };
    const [all, fresh, today, overdue, unassigned, won, lost] = await this.prisma.$transaction([
      this.prisma.lead.count({ where: { AND: [base, open] } }),
      this.prisma.lead.count({ where: { AND: [base, { status: LeadStatus.NEW }] } }),
      this.prisma.lead.count({
        where: { AND: [base, { nextFollowUpAt: { gte: startOfIstDay(now), lte: endOfIstDay(now) } }] },
      }),
      this.prisma.lead.count({ where: { AND: [base, open, { nextFollowUpAt: { lt: now } }] } }),
      this.prisma.lead.count({ where: { AND: [base, open, { ownerId: null }] } }),
      this.prisma.lead.count({ where: { AND: [base, { status: LeadStatus.WON }] } }),
      this.prisma.lead.count({ where: { AND: [base, { status: LeadStatus.LOST }] } }),
    ]);
    return { open: all, new: fresh, followUpToday: today, overdue, unassigned, won, lost };
  }

  /** Per-stage totals for the pipeline board (same filters as the list, including tab/search). */
  async statusCounts(actor: AuthUser, q: ListLeadsQuery): Promise<Record<LeadStatus, number>> {
    const where = this.buildListWhere(actor, q);
    const rows = await this.prisma.lead.groupBy({
      by: ['status'],
      where,
      _count: { _all: true },
    });
    const out = Object.fromEntries(Object.values(LeadStatus).map((s) => [s, 0])) as Record<
      LeadStatus,
      number
    >;
    for (const row of rows) out[row.status] = row._count._all;
    return out;
  }

  async get(actor: AuthUser, id: string) {
    const lead = await this.prisma.lead.findFirst({
      where: { AND: [{ id, deletedAt: null }, leadScope(actor)] },
      include: {
        owner: { select: { id: true, name: true, role: true, phone: true, managerId: true } },
        createdBy: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true } },
        interestedProperty: {
          select: {
            id: true,
            number: true,
            title: true,
            price: true,
            listingType: true,
            locality: true,
            city: true,
          },
        },
        activities: {
          orderBy: { createdAt: 'desc' },
          take: 200,
          include: { actor: { select: { id: true, name: true } } },
        },
      },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  /** Is this phone already a lead? Returns minimal info when the actor cannot see the lead. */
  async findDuplicate(actor: AuthUser, rawPhone: string, excludeId?: string) {
    const phone = normalizePhone(rawPhone);
    if (!phone) return null;
    const existing = await this.prisma.lead.findFirst({
      where: {
        deletedAt: null,
        OR: [{ phone }, { alternatePhone: phone }],
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: {
        id: true,
        name: true,
        status: true,
        createdAt: true,
        owner: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!existing) return null;
    const visible = await this.prisma.lead.count({ where: { AND: [{ id: existing.id }, leadScope(actor)] } });
    return {
      id: visible ? existing.id : null,
      name: visible ? existing.name : null,
      status: existing.status,
      ownerName: existing.owner?.name ?? 'Unassigned',
      createdAt: existing.createdAt,
      visible: visible > 0,
    };
  }

  // ---------------------------------------------------------------------------
  // Commands
  // ---------------------------------------------------------------------------

  async create(_actor: AuthUser, _dto: CreateLeadDto, _meta: RequestMeta): Promise<never> {
    throw new BadRequestException('Leads are created automatically from Meta Lead Ads only');
  }

  async update(actor: AuthUser, id: string, dto: UpdateLeadDto, meta: RequestMeta) {
    const lead = await this.findInScope(actor, id);
    const data: Prisma.LeadUncheckedUpdateInput = { ...dto };

    if (dto.phone !== undefined) {
      const phone = normalizePhoneOrThrow(dto.phone);
      if (phone !== lead.phone) {
        const dup = await this.findDuplicate(actor, phone, id);
        if (dup) {
          throw new ConflictException({
            message: `Another lead already uses this number (owned by ${dup.ownerName})`,
            code: 'DUPLICATE_LEAD',
            details: dup,
          });
        }
      }
      data.phone = phone;
    }
    if (dto.alternatePhone !== undefined) {
      data.alternatePhone = dto.alternatePhone
        ? normalizePhoneOrThrow(dto.alternatePhone, 'alternate phone')
        : null;
    }
    this.assertBudget(
      dto.budgetMin ?? lead.budgetMin ?? undefined,
      dto.budgetMax ?? lead.budgetMax ?? undefined,
    );
    if (dto.interestedPropertyId) await this.assertPropertyExists(dto.interestedPropertyId);

    const changes = diff(lead as unknown as Record<string, unknown>, data as Record<string, unknown>);
    if (Object.keys(changes).length === 0) return this.get(actor, id);

    await this.prisma.$transaction(async (tx) => {
      await tx.lead.update({ where: { id }, data });
      await tx.leadActivity.create({
        data: {
          leadId: id,
          type: LeadActivityType.UPDATED,
          actorId: actor.id,
          content: `Updated ${Object.keys(changes).join(', ')}`,
          metadata: changes as Prisma.InputJsonValue,
        },
      });
      await this.audit.log(
        {
          actorId: actor.id,
          action: 'lead.update',
          entityType: 'lead',
          entityId: id,
          changes: changes as Prisma.InputJsonValue,
          ipAddress: meta.ip,
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  async changeStatus(actor: AuthUser, id: string, dto: ChangeLeadStatusDto, meta: RequestMeta) {
    const lead = await this.findInScope(actor, id);
    if (lead.status === dto.status) return this.get(actor, id);

    const closing = CLOSED_STATUSES.includes(dto.status);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.lead.update({
        where: { id },
        data: {
          status: dto.status,
          lostReason: dto.status === LeadStatus.LOST ? dto.lostReason : null,
          nextFollowUpAt: closing ? null : undefined,
          firstContactedAt: lead.firstContactedAt ?? (dto.status !== LeadStatus.NEW ? now : undefined),
        },
      });
      await tx.leadActivity.create({
        data: {
          leadId: id,
          type: LeadActivityType.STATUS_CHANGED,
          actorId: actor.id,
          content: dto.note ?? (dto.status === LeadStatus.LOST ? `Lost: ${dto.lostReason}` : null),
          metadata: { from: lead.status, to: dto.status, lostReason: dto.lostReason ?? null },
        },
      });
      await this.audit.log(
        {
          actorId: actor.id,
          action: 'lead.status_change',
          entityType: 'lead',
          entityId: id,
          changes: { from: lead.status, to: dto.status },
          ipAddress: meta.ip,
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  async assign(actor: AuthUser, id: string, dto: AssignLeadDto, meta: RequestMeta) {
    if (actor.role === Role.SALES)
      throw new ForbiddenException('Only team leads and admins can reassign leads');
    const lead = await this.findInScope(actor, id);
    const target = await this.assertAssignable(actor, dto.ownerId);
    if (lead.ownerId === target.id) return this.get(actor, id);

    await this.prisma.$transaction((tx) => this.recordAssignment(tx, actor, lead, target, dto.note, meta));
    return this.get(actor, id);
  }

  async bulkAssign(actor: AuthUser, dto: BulkAssignLeadsDto, meta: RequestMeta) {
    if (actor.role === Role.SALES)
      throw new ForbiddenException('Only team leads and admins can reassign leads');
    const target = await this.assertAssignable(actor, dto.ownerId);
    const leads = await this.prisma.lead.findMany({
      where: { AND: [{ id: { in: dto.leadIds }, deletedAt: null }, leadScope(actor)] },
      include: { owner: { select: { name: true } } },
    });
    if (leads.length !== new Set(dto.leadIds).size)
      throw new NotFoundException('Some leads were not found or are not in your scope');

    const toMove = leads.filter((l) => l.ownerId !== target.id);
    await this.prisma.$transaction(async (tx) => {
      for (const lead of toMove) await this.recordAssignment(tx, actor, lead, target, undefined, meta);
    });
    return { assigned: toMove.length, skipped: leads.length - toMove.length };
  }

  async addActivity(actor: AuthUser, id: string, dto: AddLeadActivityDto) {
    const lead = await this.findInScope(actor, id);
    const isContact = CONTACT_TYPES.includes(dto.type);
    const now = new Date();
    if (dto.nextFollowUpAt && dto.nextFollowUpAt.getTime() < now.getTime() - 5 * 60_000) {
      throw new BadRequestException('Next follow-up must be in the future');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.leadActivity.create({
        data: {
          leadId: id,
          type: dto.type,
          actorId: actor.id,
          content: dto.content,
          metadata: dto.outcome ? { outcome: dto.outcome } : undefined,
        },
      });

      const data: Prisma.LeadUncheckedUpdateInput = {};
      if (isContact) {
        data.lastContactedAt = now;
        if (!lead.firstContactedAt) data.firstContactedAt = now;
      }
      // First real contact moves a NEW lead to CONTACTED automatically.
      if (isContact && lead.status === LeadStatus.NEW) {
        data.status = LeadStatus.CONTACTED;
        await tx.leadActivity.create({
          data: {
            leadId: id,
            type: LeadActivityType.STATUS_CHANGED,
            actorId: actor.id,
            metadata: { from: LeadStatus.NEW, to: LeadStatus.CONTACTED, automatic: true },
          },
        });
      }
      if (dto.nextFollowUpAt) {
        data.nextFollowUpAt = dto.nextFollowUpAt;
        await tx.leadActivity.create({
          data: {
            leadId: id,
            type: LeadActivityType.FOLLOW_UP_SET,
            actorId: actor.id,
            metadata: { at: dto.nextFollowUpAt.toISOString() },
          },
        });
      }
      await tx.lead.update({ where: { id }, data: { ...data, updatedAt: now } });
    });
    return this.get(actor, id);
  }

  async setFollowUp(actor: AuthUser, id: string, dto: SetFollowUpDto) {
    const lead = await this.findInScope(actor, id);
    if (CLOSED_STATUSES.includes(lead.status) && dto.at) {
      throw new BadRequestException('Re-open the lead before scheduling a follow-up');
    }
    if (dto.at && dto.at.getTime() < Date.now() - 5 * 60_000) {
      throw new BadRequestException('Follow-up must be in the future');
    }
    await this.prisma.$transaction([
      this.prisma.lead.update({ where: { id }, data: { nextFollowUpAt: dto.at } }),
      this.prisma.leadActivity.create({
        data: {
          leadId: id,
          type: LeadActivityType.FOLLOW_UP_SET,
          actorId: actor.id,
          content: dto.note,
          metadata: {
            at: dto.at ? dto.at.toISOString() : null,
            previous: lead.nextFollowUpAt?.toISOString() ?? null,
          },
        },
      }),
    ]);
    return this.get(actor, id);
  }

  /** Create (or link) a customer profile from the lead. */
  async convertToCustomer(actor: AuthUser, id: string, meta: RequestMeta) {
    const lead = await this.findInScope(actor, id);
    if (lead.customerId) return { customerId: lead.customerId, created: false };

    const types: CustomerType[] =
      lead.requirement === Requirement.RENT
        ? [CustomerType.TENANT]
        : lead.requirement === Requirement.SELL
          ? [CustomerType.SELLER]
          : [CustomerType.BUYER];

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.customer.findFirst({
        where: { phone: lead.phone, deletedAt: null },
        select: { id: true },
      });
      const customer =
        existing ??
        (await tx.customer.create({
          data: {
            name: lead.name,
            phone: lead.phone,
            alternatePhone: lead.alternatePhone,
            email: lead.email,
            city: lead.city,
            types,
            budgetMin: lead.budgetMin,
            budgetMax: lead.budgetMax,
            preferredLocations: lead.location ? [lead.location] : [],
            preferredPropertyTypes: lead.propertyType ? [lead.propertyType] : [],
            ownerId: lead.ownerId ?? actor.id,
            createdById: actor.id,
          },
          select: { id: true },
        }));
      await tx.lead.update({ where: { id }, data: { customerId: customer.id } });
      await tx.leadActivity.create({
        data: {
          leadId: id,
          type: LeadActivityType.CONVERTED,
          actorId: actor.id,
          content: existing ? 'Linked to existing customer profile' : 'Customer profile created',
          metadata: { customerId: customer.id },
        },
      });
      await this.audit.log(
        {
          actorId: actor.id,
          action: 'lead.convert',
          entityType: 'lead',
          entityId: id,
          changes: { customerId: customer.id },
          ipAddress: meta.ip,
        },
        tx,
      );
      return { customerId: customer.id, created: !existing };
    });
  }

  async remove(actor: AuthUser, id: string, meta: RequestMeta) {
    if (!isAdminLike(actor)) throw new ForbiddenException('Only admins can delete leads');
    await this.findInScope(actor, id);
    await this.prisma.lead.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({
      actorId: actor.id,
      action: 'lead.delete',
      entityType: 'lead',
      entityId: id,
      ipAddress: meta.ip,
    });
  }

  async exportCsv(actor: AuthUser, q: ListLeadsQuery): Promise<string> {
    const where = this.buildListWhere(actor, q);
    const rows = await this.prisma.lead.findMany({
      where,
      select: {
        ...listSelect,
        alternatePhone: true,
        lostReason: true,
        metaFormName: true,
        metaAdsetName: true,
      },
      orderBy: this.orderBy(q.sort),
      take: 10_000,
    });
    const header = [
      'Name',
      'Phone',
      'Alternate phone',
      'Email',
      'City',
      'Location',
      'Requirement',
      'Property type',
      'Configuration',
      'Budget min',
      'Budget max',
      'Source',
      'Status',
      'Temperature',
      'Owner',
      'Next follow-up',
      'Last contacted',
      'Campaign',
      'Ad set',
      'Ad',
      'Form',
      'Lost reason',
      'Created at',
    ];
    const iso = (d: Date | null) => (d ? d.toISOString() : '');
    const lines = rows.map((r) =>
      [
        r.name,
        r.phone,
        r.alternatePhone,
        r.email,
        r.city,
        r.location,
        r.requirement,
        r.propertyType,
        r.configuration,
        r.budgetMin,
        r.budgetMax,
        r.source,
        r.status,
        r.temperature,
        r.owner?.name,
        iso(r.nextFollowUpAt),
        iso(r.lastContactedAt),
        r.metaCampaignName,
        r.metaAdsetName,
        r.metaAdName,
        r.metaFormName,
        r.lostReason,
        iso(r.createdAt),
      ]
        .map(csvCell)
        .join(','),
    );
    return [header.join(','), ...lines].join('\n');
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async findInScope(actor: AuthUser, id: string) {
    const lead = await this.prisma.lead.findFirst({
      where: { AND: [{ id, deletedAt: null }, leadScope(actor)] },
      include: { owner: { select: { name: true } } },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  private async resolveOwnerForCreate(actor: AuthUser, requested?: string): Promise<string | null> {
    if (actor.role === Role.SALES) {
      if (requested && requested !== actor.id)
        throw new ForbiddenException('You can only add leads for yourself');
      return actor.id;
    }
    if (actor.role === Role.TEAM_LEAD) return (await this.assertAssignable(actor, requested ?? actor.id)).id;
    // Admins may leave a lead unassigned.
    return requested ? (await this.assertAssignable(actor, requested)).id : null;
  }

  private async assertAssignable(actor: AuthUser, targetId: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, name: true, role: true, managerId: true, isActive: true },
    });
    if (!target || !target.isActive) throw new BadRequestException('Selected user is not active');
    if (!canAssignLeadTo(actor, target)) {
      throw new ForbiddenException(
        target.role === Role.SALES || target.role === Role.TEAM_LEAD
          ? 'You can only assign leads within your own team'
          : 'Leads can only be assigned to team leads or sales persons',
      );
    }
    return target;
  }

  private async recordAssignment(
    tx: Db,
    actor: AuthUser,
    lead: { id: string; ownerId: string | null; owner: { name: string } | null },
    target: { id: string; name: string },
    note: string | undefined,
    meta: RequestMeta,
  ) {
    await tx.lead.update({ where: { id: lead.id }, data: { ownerId: target.id, assignedAt: new Date() } });
    await tx.leadActivity.create({
      data: {
        leadId: lead.id,
        type: LeadActivityType.ASSIGNED,
        actorId: actor.id,
        content: note ?? `Assigned to ${target.name}${lead.owner ? ` (from ${lead.owner.name})` : ''}`,
        metadata: {
          fromId: lead.ownerId,
          fromName: lead.owner?.name ?? null,
          toId: target.id,
          toName: target.name,
        },
      },
    });
    await this.audit.log(
      {
        actorId: actor.id,
        action: 'lead.assign',
        entityType: 'lead',
        entityId: lead.id,
        changes: { from: lead.ownerId, to: target.id },
        ipAddress: meta.ip,
      },
      tx,
    );
  }

  private assertBudget(min?: number | null, max?: number | null) {
    if (min != null && max != null && min > max) {
      throw new BadRequestException('Minimum budget cannot be more than maximum budget');
    }
  }

  private async assertPropertyExists(id: string) {
    const found = await this.prisma.property.count({ where: { id, deletedAt: null } });
    if (!found) throw new BadRequestException('Selected property does not exist');
  }
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  // Neutralise spreadsheet formula injection (but leave plain numbers like +919876543210 alone).
  if (/^[=@\t\r]/.test(s) || /^[+-](?!\d+$)/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

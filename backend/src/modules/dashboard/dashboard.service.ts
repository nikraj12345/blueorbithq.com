import { Injectable } from '@nestjs/common';
import { LeadStatus, ListingType, type Prisma, PropertyStatus, Role } from '@prisma/client';
import { isAdminLike, leadScope } from '../../common/access/access-policy';
import { metaLeadWhere } from '../../common/lead-filters';
import type { AuthUser } from '../../common/auth/auth-user';
import { addDays, endOfIstDay, istDateKey, startOfIstDay, startOfIstMonth } from '../../common/utils/time';
import { PrismaService } from '../../prisma/prisma.service';
import { CLOSED_STATUSES } from '../leads/leads.service';

const TREND_DAYS = 14;

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(actor: AuthUser) {
    const [properties, leads] = await Promise.all([
      this.propertyStats(),
      actor.role === Role.ACCOUNTS ? Promise.resolve(null) : this.leadStats(actor),
    ]);
    return { generatedAt: new Date(), properties, leads };
  }

  private async propertyStats() {
    const rows = await this.prisma.property.groupBy({
      by: ['listingType', 'status'],
      where: { deletedAt: null },
      _count: { _all: true },
    });
    const count = (lt: ListingType, st?: PropertyStatus) =>
      rows
        .filter((r) => r.listingType === lt && (!st || r.status === st))
        .reduce((s, r) => s + r._count._all, 0);
    return {
      forSale: count(ListingType.SALE, PropertyStatus.AVAILABLE),
      forRent: count(ListingType.RENT, PropertyStatus.AVAILABLE),
      totalSale: count(ListingType.SALE),
      totalRent: count(ListingType.RENT),
      booked: rows.filter((r) => r.status === PropertyStatus.BOOKED).reduce((s, r) => s + r._count._all, 0),
    };
  }

  private async leadStats(actor: AuthUser) {
    const now = new Date();
    const todayStart = startOfIstDay(now);
    const todayEnd = endOfIstDay(now);
    const monthStart = startOfIstMonth(now);
    const trendStart = startOfIstDay(addDays(now, -(TREND_DAYS - 1)));

    const scope: Prisma.LeadWhereInput = { AND: [leadScope(actor), { deletedAt: null }, metaLeadWhere] };
    const where = (extra: Prisma.LeadWhereInput): Prisma.LeadWhereInput => ({ AND: [scope, extra] });
    const open = { status: { notIn: CLOSED_STATUSES } };

    const [
      activeLeads,
      newToday,
      newThisMonth,
      followUpsToday,
      overdue,
      unassigned,
      wonThisMonth,
      byStatus,
      bySource,
      trendRows,
      dueToday,
      recentActivities,
    ] = await Promise.all([
      this.prisma.lead.count({ where: where(open) }),
      this.prisma.lead.count({ where: where({ createdAt: { gte: todayStart } }) }),
      this.prisma.lead.count({ where: where({ createdAt: { gte: monthStart } }) }),
      this.prisma.lead.count({
        where: where({ ...open, nextFollowUpAt: { gte: todayStart, lte: todayEnd } }),
      }),
      this.prisma.lead.count({ where: where({ ...open, nextFollowUpAt: { lt: now } }) }),
      isAdminLike(actor)
        ? this.prisma.lead.count({ where: where({ ...open, ownerId: null }) })
        : Promise.resolve(0),
      this.prisma.leadActivity.count({
        where: {
          type: 'STATUS_CHANGED',
          createdAt: { gte: monthStart },
          metadata: { path: ['to'], equals: LeadStatus.WON },
          lead: scope,
        },
      }),
      this.prisma.lead.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
      this.prisma.lead.groupBy({
        by: ['source'],
        where: where({ createdAt: { gte: addDays(now, -30) } }),
        _count: { _all: true },
      }),
      this.prisma.lead.findMany({
        where: where({ createdAt: { gte: trendStart } }),
        select: { createdAt: true },
      }),
      this.prisma.lead.findMany({
        where: where({ ...open, nextFollowUpAt: { lte: todayEnd } }),
        select: {
          id: true,
          name: true,
          phone: true,
          status: true,
          nextFollowUpAt: true,
          owner: { select: { id: true, name: true } },
        },
        orderBy: { nextFollowUpAt: 'asc' },
        take: 8,
      }),
      this.prisma.leadActivity.findMany({
        where: { lead: scope, type: { notIn: ['UPDATED'] } },
        include: { actor: { select: { id: true, name: true } }, lead: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 12,
      }),
    ]);

    // Daily new-lead trend (IST days), zero-filled.
    const buckets = new Map<string, number>();
    for (let i = TREND_DAYS - 1; i >= 0; i--) buckets.set(istDateKey(addDays(now, -i)), 0);
    for (const r of trendRows) {
      const key = istDateKey(r.createdAt);
      if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }

    const team = actor.role === Role.SALES ? null : await this.teamPerformance(actor, scope, monthStart);

    return {
      activeLeads,
      newToday,
      newThisMonth,
      followUpsToday,
      overdue,
      unassigned,
      wonThisMonth,
      byStatus: byStatus.map((r) => ({ status: r.status, count: r._count._all })),
      bySource: bySource
        .map((r) => ({ source: r.source, count: r._count._all }))
        .sort((a, b) => b.count - a.count),
      trend: [...buckets.entries()].map(([date, count]) => ({ date, count })),
      dueToday,
      recentActivities,
      team,
    };
  }

  /** Per-owner pipeline numbers for team leads and admins. */
  private async teamPerformance(actor: AuthUser, scope: Prisma.LeadWhereInput, monthStart: Date) {
    const userWhere: Prisma.UserWhereInput = isAdminLike(actor)
      ? { role: { in: [Role.SALES, Role.TEAM_LEAD] }, isActive: true }
      : { OR: [{ id: actor.id }, { managerId: actor.id }], isActive: true };

    const [users, grouped, monthNew, overdue] = await Promise.all([
      this.prisma.user.findMany({
        where: userWhere,
        select: { id: true, name: true, role: true, manager: { select: { name: true } } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.lead.groupBy({ by: ['ownerId', 'status'], where: scope, _count: { _all: true } }),
      this.prisma.lead.groupBy({
        by: ['ownerId'],
        where: { AND: [scope, { createdAt: { gte: monthStart } }] },
        _count: { _all: true },
      }),
      this.prisma.lead.groupBy({
        by: ['ownerId'],
        where: { AND: [scope, { status: { notIn: CLOSED_STATUSES }, nextFollowUpAt: { lt: new Date() } }] },
        _count: { _all: true },
      }),
    ]);

    return users.map((u) => {
      const mine = grouped.filter((g) => g.ownerId === u.id);
      const sum = (pred: (s: LeadStatus) => boolean) =>
        mine.filter((g) => pred(g.status)).reduce((s, g) => s + g._count._all, 0);
      return {
        user: { id: u.id, name: u.name, role: u.role, teamLead: u.manager?.name ?? null },
        open: sum((s) => !CLOSED_STATUSES.includes(s)),
        visits: sum((s) => s === LeadStatus.VISIT_SCHEDULED || s === LeadStatus.VISIT_DONE),
        won: sum((s) => s === LeadStatus.WON),
        lost: sum((s) => s === LeadStatus.LOST),
        newThisMonth: monthNew.find((m) => m.ownerId === u.id)?._count._all ?? 0,
        overdue: overdue.find((m) => m.ownerId === u.id)?._count._all ?? 0,
      };
    });
  }
}

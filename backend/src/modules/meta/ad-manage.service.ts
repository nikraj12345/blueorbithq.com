import { BadGatewayException, BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LeadStatus, type Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth-user';
import type { RequestMeta } from '../../common/http/request-meta';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AdReportsService } from './ad-reports.service';
import { hashContact } from './audience-hash';
import { MetaApiError, MetaGraphClient } from './meta-graph.client';

export type ObjectType = 'campaign' | 'adset' | 'ad';
export type AudienceKind = 'all' | 'won';

const AUDIENCES: Record<AudienceKind, { name: string; label: string }> = {
  all: { name: 'CRM · All enquiries', label: 'Everyone who has enquired' },
  won: { name: 'CRM · Buyers', label: 'Buyers (leads marked Won)' },
};
/** Meta needs about 100 matched people before it can build a lookalike. */
const MIN_LOOKALIKE_SOURCE = 100;

/** Everything in the CRM that changes something in the Meta ad account. */
@Injectable()
export class AdManageService {
  constructor(
    private readonly graph: MetaGraphClient,
    private readonly reports: AdReportsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private async hasPermission(): Promise<boolean> {
    try {
      const res = await this.graph.get<{ data?: { permission: string; status: string }[] }>(
        '/me/permissions',
        {},
      );
      return !!res.data?.some((p) => p.permission === 'ads_management' && p.status === 'granted');
    } catch {
      return false;
    }
  }

  async state() {
    const [permission, leads, buyers] = await Promise.all([
      this.hasPermission(),
      this.contacts('all'),
      this.contacts('won'),
    ]);
    return {
      permission,
      managementEnabled: this.config.get('META_MANAGEMENT_ENABLED', { infer: true }),
      audiencesEnabled: this.config.get('META_AUDIENCES_ENABLED', { infer: true }),
      maxDailyBudget: this.config.get('META_MAX_DAILY_BUDGET', { infer: true }),
      minLookalikeSource: MIN_LOOKALIKE_SOURCE,
      audiences: (['all', 'won'] as const).map((kind) => ({
        kind,
        label: AUDIENCES[kind].label,
        contacts: (kind === 'all' ? leads : buyers).length,
      })),
    };
  }

  private async assertAllowed(flag: 'META_MANAGEMENT_ENABLED' | 'META_AUDIENCES_ENABLED') {
    if (!this.config.get(flag, { infer: true })) {
      throw new ForbiddenException(`Switched off. Set ${flag}=yes in backend/.env and restart.`);
    }
    if (!(await this.hasPermission())) {
      throw new ForbiddenException('The Meta token does not have the ads_management permission');
    }
  }

  /** The id must be a campaign, ad set or ad of our own ad account. */
  private async find(type: ObjectType, id: string) {
    this.reports.clearCache();
    for (const ad of await this.reports.listAds()) {
      const found = type === 'ad' ? ad : type === 'adset' ? ad.adset : ad.campaign;
      if (found?.id === id) return found;
    }
    throw new BadRequestException('That item is not in your ad account');
  }

  async setStatus(
    actor: AuthUser,
    type: ObjectType,
    id: string,
    status: 'ACTIVE' | 'PAUSED',
    meta: RequestMeta,
  ) {
    await this.assertAllowed('META_MANAGEMENT_ENABLED');
    const target = await this.find(type, id);
    await this.meta(() => this.graph.post(`/${id}`, { status }));
    await this.record(actor, meta, `meta.${type}.status`, { id, name: target.name, status });
  }

  async setBudget(
    actor: AuthUser,
    type: 'campaign' | 'adset',
    id: string,
    rupees: number,
    meta: RequestMeta,
  ) {
    await this.assertAllowed('META_MANAGEMENT_ENABLED');
    const max = this.config.get('META_MAX_DAILY_BUDGET', { infer: true });
    if (rupees > max) {
      throw new BadRequestException(`Above the limit of ${max} a day (META_MAX_DAILY_BUDGET)`);
    }
    const target = await this.find(type, id);
    const current = 'daily_budget' in target ? Number(target.daily_budget) / 100 : 0;
    if (!current) {
      throw new BadRequestException('This item has no daily budget of its own (it is set elsewhere)');
    }
    await this.meta(() => this.graph.post(`/${id}`, { daily_budget: String(Math.round(rupees * 100)) }));
    await this.record(actor, meta, `meta.${type}.budget`, {
      id,
      name: target.name,
      from: current,
      to: rupees,
    });
  }

  private async contacts(kind: AudienceKind) {
    const leads = await this.prisma.lead.findMany({
      where: {
        deletedAt: null,
        consentAt: { not: null },
        ...(kind === 'won' ? { status: LeadStatus.WON } : {}),
      },
      select: { phone: true, email: true },
    });
    return leads.flatMap((l) => {
      const row = hashContact(l.phone, l.email);
      return row ? [row] : [];
    });
  }

  private async findOrCreate(kind: AudienceKind): Promise<string> {
    const { id: account } = await this.reports.adAccount();
    const list = await this.graph.get<{ data?: { id: string; name: string }[] }>(
      `/act_${account}/customaudiences`,
      { fields: 'id,name', limit: '200' },
    );
    const existing = list.data?.find((a) => a.name === AUDIENCES[kind].name);
    if (existing) return existing.id;
    const made = await this.graph.post<{ id: string }>(`/act_${account}/customaudiences`, {
      name: AUDIENCES[kind].name,
      description: AUDIENCES[kind].label,
      subtype: 'CUSTOM',
      customer_file_source: 'USER_PROVIDED_ONLY',
    });
    return made.id;
  }

  async syncAudience(actor: AuthUser, kind: AudienceKind, meta: RequestMeta) {
    await this.assertAllowed('META_AUDIENCES_ENABLED');
    const data = await this.contacts(kind);
    if (!data.length) throw new BadRequestException('There are no contacts to send yet');
    const audienceId = await this.meta(async () => {
      const id = await this.findOrCreate(kind);
      for (let i = 0; i < data.length; i += 5000) {
        await this.graph.post(`/${id}/users`, {
          payload: JSON.stringify({ schema: ['PHONE', 'EMAIL'], data: data.slice(i, i + 5000) }),
        });
      }
      return id;
    });
    await this.record(actor, meta, 'meta.audience.sync', { audienceId, kind, contacts: data.length });
    return { name: AUDIENCES[kind].name, contacts: data.length };
  }

  async createLookalike(actor: AuthUser, kind: AudienceKind, percent: number, meta: RequestMeta) {
    await this.assertAllowed('META_AUDIENCES_ENABLED');
    const count = (await this.contacts(kind)).length;
    if (count < MIN_LOOKALIKE_SOURCE) {
      throw new BadRequestException(
        `A lookalike needs at least ${MIN_LOOKALIKE_SOURCE} contacts; you have ${count}`,
      );
    }
    const name = `${AUDIENCES[kind].name} · Lookalike ${percent}%`;
    await this.meta(async () => {
      const origin = await this.findOrCreate(kind);
      const { id: account } = await this.reports.adAccount();
      // From API v27 a lookalike takes its country from the ad set that uses it.
      await this.graph.post(`/act_${account}/customaudiences`, {
        name,
        subtype: 'LOOKALIKE',
        origin_audience_id: origin,
        lookalike_spec: JSON.stringify({ type: 'similarity', ratio: percent / 100 }),
      });
    });
    await this.record(actor, meta, 'meta.audience.lookalike', { kind, percent });
    return { name };
  }

  /** Shows Meta's own reason (e.g. terms not accepted) instead of a generic 500. */
  private async meta<T>(job: () => Promise<T>): Promise<T> {
    try {
      return await job();
    } catch (err) {
      if (err instanceof MetaApiError) throw new BadGatewayException(`Meta refused: ${err.message}`);
      throw err;
    }
  }

  private async record(actor: AuthUser, meta: RequestMeta, action: string, changes: Prisma.InputJsonObject) {
    this.reports.clearCache();
    await this.audit.log({
      actorId: actor.id,
      action,
      entityType: 'meta',
      changes,
      ipAddress: meta.ip,
    });
  }
}

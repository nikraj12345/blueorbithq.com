import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { dateRange, istDate, leadCount, rowMetrics, toMetrics, type InsightRow } from './ad-metrics';
import { META_AD_INSIGHT_ROW_FIELDS, MetaGraphClient, type MetaAdGraphInsights } from './meta-graph.client';

export const BREAKDOWNS = {
  age: { breakdowns: 'age', key: ['age'] },
  gender: { breakdowns: 'gender', key: ['gender'] },
  platform: { breakdowns: 'publisher_platform', key: ['publisher_platform'] },
  placement: {
    breakdowns: 'publisher_platform,platform_position',
    key: ['publisher_platform', 'platform_position'],
  },
  region: { breakdowns: 'region', key: ['region'] },
  hour: {
    breakdowns: 'hourly_stats_aggregated_by_advertiser_time_zone',
    key: ['hourly_stats_aggregated_by_advertiser_time_zone'],
  },
} as const;
export type BreakdownKey = keyof typeof BREAKDOWNS;

interface Parent {
  id: string;
  name: string;
  effective_status?: string;
  daily_budget?: string;
}

export interface AccountAd {
  id: string;
  name: string;
  effective_status: string;
  created_time: string;
  campaign?: Parent;
  adset?: Parent;
}

const FIELDS = 'spend,impressions,clicks,actions';
const TTL = 55_000;

type AdInsightDetailRow = InsightRow & {
  ad_id?: string;
  reach?: string;
  unique_clicks?: string;
  ctr?: string;
  cpc?: string;
  cpm?: string;
  frequency?: string;
  date_start?: string;
  date_stop?: string;
};

/** Reporting over the whole ad account, including ads that have produced no lead. */
@Injectable()
export class AdReportsService {
  private readonly cache = new Map<string, { at: number; data: unknown }>();
  private account: { id: string; currency: string } | null = null;

  constructor(
    private readonly graph: MetaGraphClient,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  clearCache(): void {
    this.cache.clear();
  }

  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.data as T;
    const data = await load();
    this.cache.set(key, { at: Date.now(), data });
    return data;
  }

  async adAccount(): Promise<{ id: string; currency: string }> {
    if (this.account) return this.account;
    let id = this.config.get('META_AD_ACCOUNT_ID', { infer: true }).replace(/^act_/, '');
    if (!id) {
      const lead = await this.prisma.lead.findFirst({
        where: { metaAdId: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { metaAdId: true },
      });
      if (!lead?.metaAdId) {
        throw new BadRequestException('Set META_AD_ACCOUNT_ID in .env: there is no ad lead to read it from');
      }
      const ad = await this.graph.get<{ account_id: string }>(`/${encodeURIComponent(lead.metaAdId)}`, {
        fields: 'account_id',
      });
      id = ad.account_id;
    }
    const info = await this.graph.get<{ currency?: string }>(`/act_${id}`, { fields: 'currency' });
    this.account = { id, currency: info.currency ?? 'INR' };
    return this.account;
  }

  /** Follows Meta's paging (up to 10 pages of 500). */
  private async all<T>(path: string, params: Record<string, string>): Promise<T[]> {
    const out: T[] = [];
    let after: string | undefined;
    for (let page = 0; page < 10; page++) {
      const res = await this.graph.get<{
        data?: T[];
        paging?: { cursors?: { after?: string }; next?: string };
      }>(path, { limit: '500', ...params, ...(after ? { after } : {}) });
      out.push(...(res.data ?? []));
      after = res.paging?.next ? res.paging.cursors?.after : undefined;
      if (!after) break;
    }
    return out;
  }

  listAds(): Promise<AccountAd[]> {
    return this.cached('ads', async () => {
      const { id } = await this.adAccount();
      return this.all<AccountAd>(`/act_${id}/ads`, {
        fields:
          'id,name,effective_status,created_time,campaign{id,name,effective_status,daily_budget},adset{id,name,effective_status,daily_budget}',
      });
    });
  }

  /**
   * One (paginated) account insights call for all ads — replaces N per-ad Graph requests on Meta Ads.
   */
  async adInsightsMap(
    range?: { since: string; until: string },
    preset: 'maximum' | null = range ? null : 'maximum',
  ): Promise<Map<string, MetaAdGraphInsights>> {
    const { id } = await this.adAccount();
    const cacheKey = range
      ? `ad-insights-map:${range.since}:${range.until}`
      : `ad-insights-map:${preset ?? 'maximum'}`;
    const rows = await this.cached(cacheKey, () =>
      this.all<AdInsightDetailRow>(`/act_${id}/insights`, {
        level: 'ad',
        fields: META_AD_INSIGHT_ROW_FIELDS,
        ...(range
          ? { time_range: JSON.stringify({ since: range.since, until: range.until }) }
          : { date_preset: preset ?? 'maximum' }),
      }),
    );
    const statuses = new Map((await this.listAds()).map((a) => [a.id, a.effective_status]));
    const out = new Map<string, MetaAdGraphInsights>();
    for (const row of rows) {
      const adId = row.ad_id != null ? String(row.ad_id) : '';
      if (!adId) continue;
      const ins = this.graph.mapAdInsightRow(adId, row, statuses.get(adId) ?? null);
      out.set(adId, ins);
      this.graph.cacheAdInsights(adId, range, ins);
    }
    return out;
  }

  /** Lightweight ad list + 180d (or explicit) spend rows for surfacing ads with delivery but no CRM leads. */
  async adsForMetaAdsMerge(rangeActive: boolean, metaSince?: string, metaUntil?: string) {
    const accountAds = await this.listAds();
    const budget = (v?: string) => (v && Number(v) > 0 ? Number(v) / 100 : null);
    const parent = (p?: Parent) =>
      p
        ? { id: p.id, name: p.name, status: p.effective_status ?? null, dailyBudget: budget(p.daily_budget) }
        : null;
    if (!rangeActive) {
      const { time_range } = this.period(180);
      const { id } = await this.adAccount();
      const rows = await this.cached(`ad-rows:180`, () =>
        this.all<InsightRow>(`/act_${id}/insights`, { level: 'ad', fields: `ad_id,${FIELDS}`, time_range }),
      );
      const byAd = new Map(rows.map((r) => [String(r.ad_id), r]));
      return accountAds.map((a) => ({
        id: a.id,
        name: a.name,
        status: a.effective_status,
        createdTime: a.created_time,
        campaign: parent(a.campaign),
        adset: parent(a.adset),
        ...rowMetrics(byAd.get(a.id)),
      }));
    }
    const time_range = JSON.stringify({ since: metaSince!, until: metaUntil! });
    const { id } = await this.adAccount();
    const rows = await this.cached(`ad-rows:${metaSince}:${metaUntil}`, () =>
      this.all<InsightRow>(`/act_${id}/insights`, { level: 'ad', fields: `ad_id,${FIELDS}`, time_range }),
    );
    const byAd = new Map(rows.map((r) => [String(r.ad_id), r]));
    return accountAds.map((a) => ({
      id: a.id,
      name: a.name,
      status: a.effective_status,
      createdTime: a.created_time,
      campaign: parent(a.campaign),
      adset: parent(a.adset),
      ...rowMetrics(byAd.get(a.id)),
    }));
  }

  private period(days: number) {
    const since = istDate(days - 1);
    const until = istDate(0);
    return { since, until, time_range: JSON.stringify({ since, until }) };
  }

  /** Account or single-ad insights path; refuses ids that are not ads of this account. */
  private async target(adId?: string): Promise<string> {
    if (!adId) return `/act_${(await this.adAccount()).id}/insights`;
    if (!(await this.listAds()).some((a) => a.id === adId)) throw new NotFoundException('Ad not found');
    return `/${adId}/insights`;
  }

  async overview(days: number) {
    const { id, currency } = await this.adAccount();
    const { time_range, since, until } = this.period(days);
    const [ads, rows, crm] = await Promise.all([
      this.listAds(),
      this.cached(`ad-rows:${days}`, () =>
        this.all<InsightRow>(`/act_${id}/insights`, { level: 'ad', fields: `ad_id,${FIELDS}`, time_range }),
      ),
      this.prisma.lead.groupBy({
        by: ['metaAdId'],
        where: { deletedAt: null, metaAdId: { not: null } },
        _count: true,
      }),
    ]);
    const byAd = new Map(rows.map((r) => [String(r.ad_id), r]));
    const leads = new Map(crm.map((c) => [c.metaAdId, c._count]));
    const budget = (v?: string) => (v && Number(v) > 0 ? Number(v) / 100 : null);
    const parent = (p?: Parent) =>
      p
        ? { id: p.id, name: p.name, status: p.effective_status ?? null, dailyBudget: budget(p.daily_budget) }
        : null;
    return {
      currency,
      since,
      until,
      ads: ads
        .map((a) => ({
          id: a.id,
          name: a.name,
          status: a.effective_status,
          createdTime: a.created_time,
          campaign: parent(a.campaign),
          adset: parent(a.adset),
          crmLeads: leads.get(a.id) ?? 0,
          ...rowMetrics(byAd.get(a.id)),
        }))
        .sort((a, b) => (a.createdTime < b.createdTime ? 1 : a.createdTime > b.createdTime ? -1 : 0)),
    };
  }

  /** Same shape as {@link overview}, but for an explicit IST calendar range (e.g. Meta Ads “Today”). */
  async overviewForRange(since: string, until: string) {
    const { id, currency } = await this.adAccount();
    const time_range = JSON.stringify({ since, until });
    const cacheKey = `ad-rows:${since}:${until}`;
    const [ads, rows] = await Promise.all([
      this.listAds(),
      this.cached(cacheKey, () =>
        this.all<InsightRow>(`/act_${id}/insights`, { level: 'ad', fields: `ad_id,${FIELDS}`, time_range }),
      ),
    ]);
    const byAd = new Map(rows.map((r) => [String(r.ad_id), r]));
    const budget = (v?: string) => (v && Number(v) > 0 ? Number(v) / 100 : null);
    const parent = (p?: Parent) =>
      p
        ? { id: p.id, name: p.name, status: p.effective_status ?? null, dailyBudget: budget(p.daily_budget) }
        : null;
    return {
      currency,
      since,
      until,
      ads: ads
        .map((a) => ({
          id: a.id,
          name: a.name,
          status: a.effective_status,
          createdTime: a.created_time,
          campaign: parent(a.campaign),
          adset: parent(a.adset),
          ...rowMetrics(byAd.get(a.id)),
        }))
        .sort((a, b) => (a.createdTime < b.createdTime ? 1 : a.createdTime > b.createdTime ? -1 : 0)),
    };
  }

  async daily(days: number, adId?: string) {
    const path = await this.target(adId);
    const { currency } = await this.adAccount();
    const { since, until, time_range } = this.period(days);
    const rows = await this.cached(`daily:${days}:${adId ?? ''}`, () =>
      this.all<InsightRow>(path, { fields: FIELDS, time_increment: '1', time_range }),
    );
    const byDate = new Map(rows.map((r) => [String(r.date_start), r]));
    const items = dateRange(since, until).map((date) => ({ date, ...rowMetrics(byDate.get(date)) }));
    const sum = (k: 'spend' | 'impressions' | 'clicks' | 'leads') => items.reduce((n, i) => n + i[k], 0);
    return {
      currency,
      items,
      total: toMetrics(sum('spend'), sum('impressions'), sum('clicks'), sum('leads')),
    };
  }

  async breakdown(by: BreakdownKey, days: number, adId?: string) {
    const path = await this.target(adId);
    const { currency } = await this.adAccount();
    const { time_range } = this.period(days);
    const spec = BREAKDOWNS[by];
    const rows = await this.cached(`bd:${by}:${days}:${adId ?? ''}`, () =>
      this.all<InsightRow>(path, { fields: FIELDS, breakdowns: spec.breakdowns, time_range }),
    );
    const items = rows.map((r) => ({
      label: spec.key.map((k) => String(r[k] ?? 'unknown')).join(' · '),
      ...rowMetrics(r),
    }));
    // Meta withholds lead counts for some breakdowns; that is "not reported", not zero.
    const leadsReported = rows.some((r) => leadCount(r.actions) > 0);
    items.sort((a, b) =>
      by === 'hour' || by === 'age' ? a.label.localeCompare(b.label) : b.spend - a.spend,
    );
    return { currency, leadsReported, items };
  }

  async video(days: number) {
    const { id, currency } = await this.adAccount();
    const { time_range } = this.period(days);
    type Video = InsightRow & Record<string, { value: string }[] | unknown>;
    const metrics = [
      'video_play_actions',
      'video_thruplay_watched_actions',
      'video_p25_watched_actions',
      'video_p50_watched_actions',
      'video_p75_watched_actions',
      'video_p100_watched_actions',
      'video_avg_time_watched_actions',
    ];
    const rows = await this.cached(`video:${days}`, () =>
      this.all<Video>(`/act_${id}/insights`, {
        level: 'ad',
        fields: `ad_id,ad_name,spend,impressions,${metrics.join(',')}`,
        time_range,
      }),
    );
    const value = (r: Video, k: string) => Number((r[k] as { value: string }[] | undefined)?.[0]?.value ?? 0);
    return {
      currency,
      items: rows
        .map((r) => ({
          adId: String(r.ad_id),
          name: String(r.ad_name),
          impressions: Number(r.impressions ?? 0),
          plays: value(r, 'video_play_actions'),
          thruPlays: value(r, 'video_thruplay_watched_actions'),
          p25: value(r, 'video_p25_watched_actions'),
          p50: value(r, 'video_p50_watched_actions'),
          p75: value(r, 'video_p75_watched_actions'),
          p100: value(r, 'video_p100_watched_actions'),
          avgSeconds: value(r, 'video_avg_time_watched_actions'),
        }))
        .filter((v) => v.plays > 0)
        .sort((a, b) => b.plays - a.plays),
    };
  }
}

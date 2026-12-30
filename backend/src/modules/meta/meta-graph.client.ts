import { createHmac } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { leadCostFromMetaInsights } from './ad-metrics';
import { creativeFormIds, mapAdSetup, type AdSetup, type RawAd, type RawForm } from './ad-setup';
import type { MetaGraphLead } from './meta-lead.mapper';

const LEAD_FIELDS =
  'id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,is_organic,platform';

export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly metaCode?: number,
  ) {
    super(message);
  }
  /** Token expired / permission revoked: retrying will not help until an admin fixes it. */
  get isAuthError(): boolean {
    return this.metaCode === 190 || this.metaCode === 10 || this.metaCode === 200 || this.status === 401;
  }
}

export interface MetaAdGraphInsights {
  adId: string;
  effectiveStatus: string | null;
  impressions: number | null;
  reach: number | null;
  clicks: number | null;
  uniqueClicks: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  spend: number | null;
  frequency: number | null;
  costPerLead: number | null;
  /** Lead count from Meta `actions` for the same date range as spend/CPL. */
  metaLeads: number | null;
  dateStart: string | null;
  dateStop: string | null;
  error?: string;
}

// Just under the 1-minute screen refresh, so each refresh gets new figures.
const INSIGHT_CACHE_TTL_MS = 55_000;
const INSIGHT_FIELDS =
  'impressions,reach,clicks,unique_clicks,ctr,cpc,cpm,spend,frequency,actions,cost_per_action_type,cost_per_result,date_start,date_stop';

export const META_AD_INSIGHT_ROW_FIELDS = `ad_id,${INSIGHT_FIELDS}`;

const PAGE_TOKEN_TTL_MS = 60 * 60_000;
const FORMS_CACHE_TTL_MS = 5 * 60_000;

/**
 * Thin client for the Meta Graph API calls the CRM needs.
 *
 * META_ACCESS_TOKEN is a System User token. Page-level endpoints (lead forms and their
 * leads) require a *Page* access token, which is derived from it and cached here.
 */
@Injectable()
export class MetaGraphClient {
  private readonly logger = new Logger(MetaGraphClient.name);
  private readonly pageTokens = new Map<string, { token: string; at: number }>();
  private readonly adInsightsCache = new Map<string, { at: number; data: MetaAdGraphInsights }>();
  private readonly formsCache = new Map<string, { at: number; data: { id: string; name: string; status: string }[] }>();

  private readonly adSetupCache = new Map<string, { at: number; data: AdSetup }>();

  constructor(private readonly config: ConfigService<Env, true>) {}

  get isConfigured(): boolean {
    return (
      !!this.config.get('META_ACCESS_TOKEN', { infer: true }) &&
      !!this.config.get('META_APP_SECRET', { infer: true })
    );
  }

  /** Page access token for a Page the System User manages (cached for an hour). */
  async pageToken(pageId: string): Promise<string> {
    const cached = this.pageTokens.get(pageId);
    if (cached && Date.now() - cached.at < PAGE_TOKEN_TTL_MS) return cached.token;
    const res = await this.get<{ access_token?: string }>(`/${encodeURIComponent(pageId)}`, {
      fields: 'access_token',
    });
    if (!res.access_token) {
      throw new MetaApiError(
        `No Page access token for page ${pageId}: is the Page assigned to the System User?`,
        403,
        200,
      );
    }
    this.pageTokens.set(pageId, { token: res.access_token, at: Date.now() });
    return res.access_token;
  }

  /** Reads a lead. With a pageId it uses that Page's token, which Meta requires for lead data. */
  async getLead(leadgenId: string, pageId?: string | null): Promise<MetaGraphLead> {
    const token = pageId ? await this.pageToken(pageId) : undefined;
    const lead = await this.get<MetaGraphLead>(
      `/${encodeURIComponent(leadgenId)}`,
      { fields: LEAD_FIELDS },
      token,
    );
    if (lead.form_id && !lead.form_name) {
      try {
        const form = await this.get<{ name?: string }>(
          `/${encodeURIComponent(lead.form_id)}`,
          { fields: 'name' },
          token,
        );
        lead.form_name = form.name;
      } catch (err) {
        this.logger.warn(`Could not read form name for ${lead.form_id}: ${(err as Error).message}`);
      }
    }
    return lead;
  }

  async listForms(pageId: string): Promise<{ id: string; name: string; status: string }[]> {
    const cached = this.formsCache.get(pageId);
    if (cached && Date.now() - cached.at < FORMS_CACHE_TTL_MS) return cached.data;
    const res = await this.get<{ data: { id: string; name: string; status: string }[] }>(
      `/${encodeURIComponent(pageId)}/leadgen_forms`,
      { fields: 'id,name,status', limit: '100' },
      await this.pageToken(pageId),
    );
    const data = res.data ?? [];
    this.formsCache.set(pageId, { at: Date.now(), data });
    return data;
  }

  /** Leads submitted to a form since a unix timestamp (used by reconciliation). */
  async listFormLeadIds(pageId: string, formId: string, sinceUnix: number): Promise<string[]> {
    const token = await this.pageToken(pageId);
    const ids: string[] = [];
    let after: string | undefined;
    for (let page = 0; page < 20; page++) {
      const res = await this.get<{
        data: { id: string }[];
        paging?: { cursors?: { after?: string }; next?: string };
      }>(
        `/${encodeURIComponent(formId)}/leads`,
        {
          fields: 'id',
          limit: '100',
          filtering: JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: sinceUnix }]),
          ...(after ? { after } : {}),
        },
        token,
      );
      ids.push(...(res.data ?? []).map((d) => d.id));
      after = res.paging?.next ? res.paging.cursors?.after : undefined;
      if (!after) break;
    }
    return ids;
  }

  /**
   * Fetches live ad status & Marketing API insights (impressions, reach, clicks, CTR,
   * CPC, CPM, spend, frequency, cost per lead) for a Meta Ad ID. Cached for 5 minutes.
   */
  /** Turns one account-level `level=ad` insights row into the shape the Meta Ads screen expects. */
  mapAdInsightRow(
    adId: string,
    row:
      | {
          impressions?: string;
          reach?: string;
          clicks?: string;
          unique_clicks?: string;
          ctr?: string;
          cpc?: string;
          cpm?: string;
          spend?: string;
          frequency?: string;
          date_start?: string;
          date_stop?: string;
          actions?: Array<{ action_type: string; value: string }>;
          cost_per_action_type?: Array<{ action_type: string; value: string }>;
          cost_per_result?: Array<{ indicator: string; values?: Array<{ value: string }> }>;
        }
      | undefined,
    effectiveStatus: string | null,
  ): MetaAdGraphInsights {
    const num = (v?: string) => (v !== undefined && v !== null && v !== '' ? Number(v) : null);
    const { costPerLead, metaLeads } = row
      ? leadCostFromMetaInsights(row)
      : { costPerLead: null, metaLeads: 0 };
    return {
      adId,
      effectiveStatus,
      impressions: num(row?.impressions),
      reach: num(row?.reach),
      clicks: num(row?.clicks),
      uniqueClicks: num(row?.unique_clicks),
      ctr: num(row?.ctr),
      cpc: num(row?.cpc),
      cpm: num(row?.cpm),
      spend: num(row?.spend),
      frequency: num(row?.frequency),
      costPerLead,
      metaLeads: row ? metaLeads : null,
      dateStart: row?.date_start ?? null,
      dateStop: row?.date_stop ?? null,
    };
  }

  cacheAdInsights(adId: string, range: { since: string; until: string } | undefined, data: MetaAdGraphInsights) {
    const cacheKey = range ? `${adId}:${range.since}:${range.until}` : adId;
    this.adInsightsCache.set(cacheKey, { at: Date.now(), data });
  }

  async getAdInsights(
    adId: string,
    range?: { since: string; until: string },
  ): Promise<MetaAdGraphInsights> {
    const cacheKey = range ? `${adId}:${range.since}:${range.until}` : adId;
    const cached = this.adInsightsCache.get(cacheKey);
    if (cached && Date.now() - cached.at < INSIGHT_CACHE_TTL_MS) return cached.data;

    try {
      const [adRes, insRes] = await Promise.all([
        this.get<{ effective_status?: string; status?: string }>(`/${encodeURIComponent(adId)}`, {
          fields: 'effective_status,status',
        }),
        this.get<{
          data?: Array<{
            impressions?: string;
            reach?: string;
            clicks?: string;
            unique_clicks?: string;
            ctr?: string;
            cpc?: string;
            cpm?: string;
            spend?: string;
            frequency?: string;
            date_start?: string;
            date_stop?: string;
            actions?: Array<{ action_type: string; value: string }>;
            cost_per_action_type?: Array<{ action_type: string; value: string }>;
            cost_per_result?: Array<{ indicator: string; values?: Array<{ value: string }> }>;
          }>;
        }>(`/${encodeURIComponent(adId)}/insights`, {
          fields: INSIGHT_FIELDS,
          ...(range
            ? { time_range: JSON.stringify({ since: range.since, until: range.until }) }
            : { date_preset: 'maximum' }),
        }),
      ]);

      const row = insRes.data?.[0];
      const data = this.mapAdInsightRow(
        adId,
        row,
        adRes.effective_status ?? adRes.status ?? null,
      );
      this.adInsightsCache.set(cacheKey, { at: Date.now(), data });
      return data;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const fallback: MetaAdGraphInsights = {
        adId,
        effectiveStatus: null,
        impressions: null,
        reach: null,
        clicks: null,
        uniqueClicks: null,
        ctr: null,
        cpc: null,
        cpm: null,
        spend: null,
        frequency: null,
        costPerLead: null,
        metaLeads: null,
        dateStart: null,
        dateStop: null,
        error: message,
      };
      this.adInsightsCache.set(cacheKey, { at: Date.now(), data: fallback });
      return fallback;
    }
  }

  /** How an ad is configured: campaign, ad set, audience, creative and instant form. */
  async getAdSetup(adId: string, knownFormIds: string[]): Promise<AdSetup> {
    const cached = this.adSetupCache.get(adId);
    if (cached && Date.now() - cached.at < INSIGHT_CACHE_TTL_MS) return cached.data;

    const ad = await this.get<RawAd & { account_id: string }>(`/${encodeURIComponent(adId)}`, {
      fields: [
        'name,effective_status,created_time,account_id,preview_shareable_link',
        'creative.thumbnail_width(600).thumbnail_height(600){title,body,thumbnail_url,image_url,call_to_action_type,object_story_spec,asset_feed_spec}',
        'adset{name,effective_status,daily_budget,lifetime_budget,bid_strategy,bid_amount,billing_event,optimization_goal,destination_type,start_time,end_time,attribution_spec,promoted_object,targeting}',
        'campaign{name,objective,effective_status,buying_type,daily_budget,lifetime_budget,bid_strategy,special_ad_categories,start_time,stop_time}',
      ].join(','),
    });
    const account = await this.get<{ currency?: string; timezone_name?: string }>(`/act_${ad.account_id}`, {
      fields: 'currency,timezone_name',
    });

    const formIds = [...new Set([...creativeFormIds(ad.creative), ...knownFormIds])];
    const pageId = ad.adset?.promoted_object?.page_id;
    const forms: RawForm[] = [];
    if (pageId) {
      for (const formId of formIds) {
        try {
          forms.push(
            await this.get<RawForm>(
              `/${encodeURIComponent(formId)}`,
              {
                fields:
                  'id,name,status,phone_otp_verification_type,questions,context_card,question_page_custom_headline,thank_you_page',
              },
              await this.pageToken(pageId),
            ),
          );
        } catch (err) {
          this.logger.warn(`Could not read form ${formId}: ${(err as Error).message}`);
        }
      }
    }

    const data = mapAdSetup(ad, forms, account.currency ?? 'INR', account.timezone_name ?? 'Asia/Kolkata');
    this.adSetupCache.set(adId, { at: Date.now(), data });
    return data;
  }

  /** Ads currently delivering in the ad account that owns `anyAdId`. */
  async listActiveAds(anyAdId: string): Promise<{ id: string; name: string }[]> {
    const ad = await this.get<{ account_id?: string }>(`/${encodeURIComponent(anyAdId)}`, {
      fields: 'account_id',
    });
    if (!ad.account_id) return [];
    const res = await this.get<{ data?: { id: string; name: string }[] }>(`/act_${ad.account_id}/ads`, {
      fields: 'id,name',
      effective_status: JSON.stringify(['ACTIVE']),
      limit: '100',
    });
    return res.data ?? [];
  }

  /** Ad copy plus delivery split by day, age/gender and platform: the material for advice. */
  async getAdContext(adId: string) {
    const id = encodeURIComponent(adId);
    const fields = 'impressions,clicks,ctr,spend,actions';
    const rows = async (params: Record<string, string>) => {
      try {
        const res = await this.get<{ data?: Record<string, unknown>[] }>(`/${id}/insights`, {
          fields,
          date_preset: 'maximum',
          limit: '100',
          ...params,
        });
        // Keep only the lead count out of Meta's long "actions" list.
        return (res.data ?? []).map(({ actions, ...row }) => ({
          ...row,
          leads: (actions as { action_type: string; value: string }[] | undefined)?.find(
            (a) => a.action_type === 'lead',
          )?.value,
        }));
      } catch (err) {
        this.logger.warn(`Ad breakdown unavailable for ${adId}: ${(err as Error).message}`);
        return [];
      }
    };
    type Copy = { title?: string; body?: string; name?: string; message?: string };
    const found = await this.get<{
      creative?: Copy & {
        object_story_spec?: { video_data?: Copy; link_data?: Copy };
        asset_feed_spec?: { titles?: { text: string }[]; bodies?: { text: string }[] };
      };
    }>(`/${id}`, {
      fields: 'creative{title,body,object_story_spec,asset_feed_spec}',
    }).catch(() => ({ creative: undefined }));
    // Meta keeps ad copy in a different place for plain, video and multi-text ads.
    const c = found.creative;
    const story = c?.object_story_spec?.video_data ?? c?.object_story_spec?.link_data;
    const creative = {
      headlines: [
        c?.title,
        story?.title,
        story?.name,
        ...(c?.asset_feed_spec?.titles ?? []).map((t) => t.text),
      ].filter(Boolean),
      texts: [c?.body, story?.message, ...(c?.asset_feed_spec?.bodies ?? []).map((t) => t.text)].filter(
        Boolean,
      ),
    };
    const [daily, ageGender, platform] = await Promise.all([
      rows({ time_increment: '1' }),
      rows({ breakdowns: 'age,gender' }),
      rows({ breakdowns: 'publisher_platform' }),
    ]);
    return { creative, daily: daily.slice(-14), ageGender, platform };
  }

  /** Writes to Meta. Only AdManageService calls this, behind its switches. */
  async post<T>(path: string, params: Record<string, string>): Promise<T> {
    return this.request<T>('POST', path, params);
  }

  async get<T>(path: string, params: Record<string, string>, tokenOverride?: string): Promise<T> {
    return this.request<T>('GET', path, params, tokenOverride);
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    params: Record<string, string>,
    tokenOverride?: string,
  ): Promise<T> {
    const token = tokenOverride ?? this.config.get('META_ACCESS_TOKEN', { infer: true });
    const secret = this.config.get('META_APP_SECRET', { infer: true });
    const version = this.config.get('META_GRAPH_VERSION', { infer: true });
    if (!token || !secret) throw new MetaApiError('Meta integration is not configured', 0);

    const url = new URL(`https://graph.facebook.com/${version}${path}`);
    // Writes go in the body so that values (e.g. hashed contacts) never sit in a URL.
    const form = new URLSearchParams({
      ...params,
      access_token: token,
      appsecret_proof: createHmac('sha256', secret).update(token).digest('hex'),
    });
    if (method === 'GET') url.search = form.toString();

    const res = await fetch(url, {
      method,
      ...(method === 'POST' ? { body: form } : {}),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
    if (!res.ok || body.error) {
      throw new MetaApiError(
        body.error?.message ?? `Meta API HTTP ${res.status}`,
        res.status,
        body.error?.code,
      );
    }
    return body;
  }
}

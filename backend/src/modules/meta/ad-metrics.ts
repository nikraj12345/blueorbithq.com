/** Pure helpers that turn Meta insight rows into numbers. */

export interface InsightRow {
  [key: string]: unknown;
  spend?: string;
  impressions?: string;
  clicks?: string;
  actions?: Action[];
}

export interface Action {
  action_type: string;
  value: string;
}

interface CostPerAction {
  action_type: string;
  value: string;
}

interface CostPerResult {
  indicator: string;
  values?: Array<{ value: string }>;
}

export interface Metrics {
  spend: number;
  impressions: number;
  clicks: number;
  leads: number;
  ctr: number | null;
  costPerLead: number | null;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Lead-related `actions` / `cost_per_action_type` types (Instant Form & pixel). */
export const LEAD_ACTION_TYPES = [
  'lead',
  'onsite_conversion.lead_grouped',
  'onsite_conversion.lead',
  'leadgen_grouped',
  'offsite_conversion.fb_pixel_lead',
] as const;

const isLeadActionType = (t: string) =>
  LEAD_ACTION_TYPES.some((k) => k === t) || t.includes('lead');

/** Meta reports the same lead under several action types; prefer the primary `lead` row. */
export const leadCount = (actions: Action[] | undefined): number => {
  if (!actions?.length) return 0;
  for (const type of LEAD_ACTION_TYPES) {
    const row = actions.find((a) => a.action_type === type);
    if (row?.value != null && row.value !== '') {
      const n = Number(row.value);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return 0;
};

/** Cost per lead from Meta insights (`cost_per_result` / `cost_per_action_type`), not CRM math. */
export function leadCostFromMetaInsights(row: {
  spend?: string;
  actions?: Action[];
  cost_per_action_type?: CostPerAction[];
  cost_per_result?: CostPerResult[];
}): { costPerLead: number | null; metaLeads: number } {
  const metaLeads = leadCount(row.actions);
  const spend = Number(row.spend ?? 0);

  for (const entry of row.cost_per_result ?? []) {
    if (!entry.indicator?.toLowerCase().includes('lead')) continue;
    const v = entry.values?.[0]?.value;
    if (v == null || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) {
      return { costPerLead: round(n), metaLeads };
    }
  }

  for (const type of LEAD_ACTION_TYPES) {
    const cpa = row.cost_per_action_type?.find((a) => a.action_type === type);
    if (cpa?.value != null && cpa.value !== '') {
      const n = Number(cpa.value);
      if (Number.isFinite(n) && n >= 0) {
        return { costPerLead: round(n), metaLeads };
      }
    }
  }

  for (const cpa of row.cost_per_action_type ?? []) {
    if (!isLeadActionType(cpa.action_type)) continue;
    const n = Number(cpa.value);
    if (Number.isFinite(n) && n >= 0) {
      return { costPerLead: round(n), metaLeads };
    }
  }

  return {
    costPerLead: metaLeads > 0 && Number.isFinite(spend) ? round(spend / metaLeads) : null,
    metaLeads,
  };
}

export function toMetrics(spend: number, impressions: number, clicks: number, leads: number): Metrics {
  return {
    spend: round(spend),
    impressions,
    clicks,
    leads,
    ctr: impressions ? round((clicks / impressions) * 100) : null,
    costPerLead: leads ? round(spend / leads) : null,
  };
}

export const rowMetrics = (r: InsightRow | undefined) =>
  toMetrics(
    Number(r?.spend ?? 0),
    Number(r?.impressions ?? 0),
    Number(r?.clicks ?? 0),
    leadCount(r?.actions),
  );

/** Every date from `since` to `until` inclusive, so quiet days show as zero rather than vanish. */
export function dateRange(since: string, until: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${since}T00:00:00Z`); t <= Date.parse(`${until}T00:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

const IST = 'Asia/Kolkata';

/** Calendar date (YYYY-MM-DD) in India for an instant — used for Meta `time_range`. */
export const istCalendarDate = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(d);

/** Calendar date in India, `daysAgo` days back. */
export const istDate = (daysAgo = 0, now = new Date()) =>
  istCalendarDate(new Date(now.getTime() - daysAgo * 86_400_000));

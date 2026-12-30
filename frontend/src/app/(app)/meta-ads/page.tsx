'use client';

import {
  Activity,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Megaphone,
  PauseCircle,
  Search,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { LeadStatusBadge, TemperatureBadge } from '@/components/leads/lead-badges';
import { AdAiInsightsPanel } from '@/components/meta/ad-ai-insights-panel';
import { AdSetupView, OtpField } from '@/components/meta/ad-setup';
import { Badge } from '@/components/ui/badge';
import { SourceIcon } from '@/components/ui/brand-icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/form-controls';
import { EmptyState, SegmentedTabs, Skeleton } from '@/components/ui/misc';
import { LEAD_STATUS, LEAD_STATUSES } from '@/lib/constants';
import { formatDate, formatDateTime, formatPhone, humanize, initials, timeAgo } from '@/lib/format';
import { computeDateBounds, DATE_PRESETS, type DatePreset } from '@/lib/date-range';
import { useMetaAdInstances, useMetaAds } from '@/lib/queries';
import type { MetaAdDuplicateEvent, MetaAdItem, MetaAdLeadInstance } from '@/lib/types';
import { useUrlState } from '@/lib/use-url-state';
import { cn } from '@/lib/utils';

const DATE_KEYS = ['dateRange', 'from', 'to'] as const;

function metaLeadsTitle(ad: MetaAdItem): string | undefined {
  const parts = [
    `${ad.totalLeads} form submission${ad.totalLeads === 1 ? '' : 's'}`,
    `${ad.crmLeads} unique in CRM`,
  ];
  if ((ad.duplicateSubmissions ?? 0) > 0) {
    parts.push(`${ad.duplicateSubmissions} re-enquiry duplicate${ad.duplicateSubmissions === 1 ? '' : 's'}`);
  }
  return parts.join(' · ');
}

type AdLeadRow =
  | { kind: 'lead'; at: string; lead: MetaAdLeadInstance }
  | { kind: 'duplicate'; at: string; event: MetaAdDuplicateEvent };

function adLeadRows(ad: MetaAdItem): AdLeadRow[] {
  const rows: AdLeadRow[] = [
    ...ad.leads.map((lead) => ({
      kind: 'lead' as const,
      at: lead.consentAt ?? lead.createdAt,
      lead,
    })),
    ...(ad.duplicateEvents ?? []).map((event) => ({
      kind: 'duplicate' as const,
      at: event.receivedAt,
      event,
    })),
  ];
  rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return rows;
}

function formatResponseMins(mins: number | null): string {
  if (mins === null) return '—';
  if (mins < 60) return `${mins}m`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
}

const PLATFORM: Record<string, string> = {
  fb: 'Facebook',
  ig: 'Instagram',
  an: 'Audience Network',
  msg: 'Messenger',
  wa: 'WhatsApp',
};

const platformSummary = (ad: MetaAdItem) =>
  ad.platforms.map((p) => `${PLATFORM[p.name] ?? p.name} ${p.count}`).join(' · ');

function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return n.toLocaleString('en-IN');
}

function fmtCurrency(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

/** Roll up KPIs from ad rows so top cards always match list + detail metrics. */
function summarizeAdItems(ads: MetaAdItem[]) {
  let totalImpressions = 0;
  let totalClicks = 0;
  let totalSpend = 0;
  let hasSpend = false;
  let totalLeads = 0;
  let totalDuplicateSubmissions = 0;
  let totalWon = 0;
  let respSum = 0;
  let respCount = 0;

  for (const ad of ads) {
    totalLeads += ad.totalLeads;
    totalDuplicateSubmissions += ad.duplicateSubmissions ?? 0;
    totalWon += ad.wonLeads;
    if (ad.insights?.impressions != null) totalImpressions += ad.insights.impressions;
    if (ad.insights?.clicks != null) totalClicks += ad.insights.clicks;
    if (ad.insights?.spend != null) {
      totalSpend += ad.insights.spend;
      hasSpend = true;
    }
    if (ad.avgResponseMinutes != null && ad.crmLeads > 0) {
      respSum += ad.avgResponseMinutes * ad.crmLeads;
      respCount += ad.crmLeads;
    }
  }

  const runningAds = ads.filter((a) => a.runStatus === 'RUNNING').length;
  return {
    totalAds: ads.length,
    runningAds,
    doneAds: ads.length - runningAds,
    totalMetaLeads: totalLeads,
    totalDuplicateSubmissions,
    totalWon,
    avgResponseMinutes: respCount > 0 ? Math.round(respSum / respCount) : null,
    totalImpressions,
    totalClicks,
    avgCtr:
      totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 10000) / 100 : null,
    totalSpend: hasSpend ? Math.round(totalSpend * 100) / 100 : null,
  };
}

export default function MetaAdsPage() {
  return (
    <Suspense>
      <MetaAdsScreen />
    </Suspense>
  );
}

function MetaAdsScreen() {
  const [dateState, setDateState] = useUrlState(DATE_KEYS);
  const datePreset = (dateState.dateRange || '') as DatePreset;
  const apiRange = useMemo(
    () => computeDateBounds(datePreset, dateState.from, dateState.to),
    [datePreset, dateState.from, dateState.to],
  );
  const hasDateFilter = Boolean(datePreset);
  const { data, isLoading, isFetching } = useMetaAds(hasDateFilter ? apiRange : undefined);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'RUNNING' | 'DONE'>('ALL');
  const [platformFilter, setPlatformFilter] = useState<'ALL' | 'fb' | 'ig'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const items = useMemo(() => {
    const list = data?.items ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((ad) => {
      if (statusFilter !== 'ALL' && ad.runStatus !== statusFilter) return false;
      if (platformFilter !== 'ALL' && !ad.platforms.some((p) => p.name === platformFilter)) return false;
      if (q) {
        const hay = [ad.adName, ad.campaignName, ad.adsetName, ad.formName, ad.adId, ad.campaignId]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, statusFilter, platformFilter, search]);

  const selectedAd: MetaAdItem | null = items.find((a) => a.key === selectedKey) ?? items[0] ?? null;

  if (isLoading || !data) return <MetaAdsSkeleton />;

  const summary = summarizeAdItems(data.items);
  const periodRefreshing = isFetching && hasDateFilter;
  const metricHint = hasDateFilter ? 'In selected period' : undefined;

  return (
    <div
      className={cn(
        'flex flex-col gap-[18px] transition-opacity',
        periodRefreshing && 'pointer-events-none opacity-60',
      )}
    >
      {/* {hasDateFilter && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E0B04A]/40 bg-[#FBF3DD] px-4 py-2 text-[12px] text-[#0A1128]">
          <Calendar className="size-3.5 shrink-0 text-[#A8761B]" />
          <span>
            Showing leads & Meta metrics for{' '}
            <strong>
              {DATE_PRESETS.find((p) => p.value === datePreset)?.label ?? 'selected dates'}
            </strong>
            {datePreset === 'custom' && dateState.from && (
              <>
                {' '}
                ({dateState.from}
                {dateState.to ? ` → ${dateState.to}` : ''})
              </>
            )}
          </span>
        </div>
      )} */}

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex flex-col gap-[14px] rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
          <div className="flex items-center justify-between">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[#E8F0FE] text-[#2563EB]">
              <Megaphone className="size-5" />
            </div>
            <span className="rounded-full bg-[#E8F0FE] px-[9px] py-[3px] text-[11px] font-medium text-[#2563EB]">
              FB & IG
            </span>
          </div>
          <div>
            <div className="text-[30px] leading-[1.15] font-bold tracking-[-0.02em] text-[#0F172A]">
              {summary.totalAds}
            </div>
            <div className="mt-0.5 text-[13px] font-medium text-[#64748B]">
              {metricHint ?? 'Total Meta ads'}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-[14px] rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
          <div className="flex items-center justify-between">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[#E8F7EE] text-[#16A34A]">
              <Activity className="size-5" />
            </div>
            <span className="rounded-full bg-[#E8F7EE] px-[9px] py-[3px] text-[11px] font-medium text-[#16A34A]">
              ● Active
            </span>
          </div>
          <div>
            <div className="text-[30px] leading-[1.15] font-bold tracking-[-0.02em] text-[#0F172A]">
              {summary.runningAds}
            </div>
            <div className="mt-0.5 text-[13px] font-medium text-[#64748B]">Running ads</div>
          </div>
        </div>

        <div className="flex flex-col gap-[14px] rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
          <div className="flex items-center justify-between">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[#F5F6FA] text-[#64748B]">
              <CheckCircle2 className="size-5" />
            </div>
            <span className="rounded-full bg-[#F5F6FA] px-[9px] py-[3px] text-[11px] font-medium text-[#64748B]">
              Completed
            </span>
          </div>
          <div>
            <div className="text-[30px] leading-[1.15] font-bold tracking-[-0.02em] text-[#0F172A]">
              {summary.doneAds}
            </div>
            <div className="mt-0.5 text-[13px] font-medium text-[#64748B]">Done / ended ads</div>
          </div>
        </div>

        <div className="flex flex-col gap-[14px] rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
          <div className="flex items-center justify-between">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[#FBF3DD] text-[#A8761B]">
              <Trophy className="size-5" />
            </div>
            <span className="rounded-full bg-[#FBF3DD] px-[9px] py-[3px] text-[11px] font-medium text-[#A8761B]">
              {summary.totalWon} won ·{' '}
              {summary.avgCtr != null
                ? `${summary.avgCtr}% CTR`
                : `${formatResponseMins(summary.avgResponseMinutes)} resp`}
            </span>
          </div>
          <div>
            <div className="text-[30px] leading-[1.15] font-bold tracking-[-0.02em] text-[#0F172A]">
              {summary.totalMetaLeads}
            </div>
            <div className="mt-0.5 text-[13px] font-medium text-[#64748B]">
              {summary.totalImpressions > 0
                ? `${fmtNum(summary.totalImpressions)} impr · ${fmtNum(summary.totalClicks)} clicks${metricHint ? ' · period' : ''}`
                : metricHint ?? 'Total Meta leads'}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-[#E7EAF3] bg-[#F8FAFC] px-4 py-2.5 text-[12px] text-[#64748B]">
        <Users className="size-3.5 shrink-0 text-[#94A3B8]" />
        <span>
          <strong className="font-semibold tabular-nums text-[#0F172A]">
            {summary.totalDuplicateSubmissions}
          </strong>{' '}
          duplicate lead{summary.totalDuplicateSubmissions === 1 ? '' : 's'}
          {metricHint ? ` ${metricHint.toLowerCase()}` : ''}
          <span className="text-[#94A3B8]"> · re-enquiries from numbers already in CRM</span>
        </span>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs
            value={statusFilter}
            onChange={setStatusFilter}
            items={[
              { value: 'ALL', label: 'All ads', count: data.items.length },
              {
                value: 'RUNNING',
                label: 'Running',
                count: data.items.filter((a) => a.runStatus === 'RUNNING').length,
              },
              {
                value: 'DONE',
                label: 'Done',
                count: data.items.filter((a) => a.runStatus === 'DONE').length,
              },
            ]}
          />

          <div className="relative min-w-[220px] sm:w-[260px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#94A3B8]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ad, campaign, form…"
              className="h-[34px] rounded-[10px] border-[#E7EAF3] bg-white pl-8 text-[12px]"
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  'inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border bg-white px-3 text-[12px] transition-colors outline-none',
                  platformFilter !== 'ALL'
                    ? 'border-[#E0B04A] bg-[#FDF8EC] text-[#0F172A]'
                    : 'border-[#E7EAF3] text-[#64748B] hover:border-slate-300',
                )}
              >
                <span>Platform:</span>
                <span className="font-semibold text-[#0F172A]">
                  {platformFilter === 'ALL' ? 'All' : platformFilter === 'fb' ? 'Facebook' : 'Instagram'}
                </span>
                <ChevronDown className="ml-0.5 size-3.5 text-[#94A3B8]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="min-w-[160px] rounded-xl border border-[#E7EAF3] bg-white p-1.5 shadow-[0_8px_24px_rgba(10,17,40,0.08)]"
            >
              {(
                [
                  { value: 'ALL', label: 'All platforms' },
                  { value: 'fb', label: 'Facebook' },
                  { value: 'ig', label: 'Instagram' },
                ] as const
              ).map((opt) => (
                <DropdownMenuItem
                  key={opt.value}
                  onSelect={() => setPlatformFilter(opt.value)}
                  className={cn(
                    'flex items-center justify-between rounded-lg px-2.5 py-2 text-[12.5px] font-medium',
                    platformFilter === opt.value
                      ? 'bg-[#FBF3DD] font-semibold text-[#0A1128] data-[highlighted]:bg-[#FBF3DD]'
                      : 'text-[#0F172A] data-[highlighted]:bg-[#F5F6FA]',
                  )}
                >
                  <span>{opt.label}</span>
                  {platformFilter === opt.value && <Check className="size-3.5 text-[#A8761B]" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <MetaDateFilter
            preset={datePreset}
            from={dateState.from}
            to={dateState.to}
            onPresetChange={(v) =>
              setDateState({
                dateRange: v || null,
                ...(v !== 'custom' ? { from: null, to: null } : {}),
              })
            }
            onFromChange={(v) => setDateState({ from: v || null, dateRange: 'custom' })}
            onToChange={(v) => setDateState({ to: v || null, dateRange: 'custom' })}
            onClear={() => setDateState({ dateRange: null, from: null, to: null })}
          />
        </div>

        <Link
          href="/settings/meta"
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#E7EAF3] bg-white px-3.5 text-[12.5px] font-semibold text-[#0F172A] hover:border-slate-300 hover:bg-[#F8FAFC]"
        >
          Sync & Webhook Settings <ArrowUpRight className="size-3.5" />
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="rounded-[18px] border border-[#E7EAF3] bg-white">
          <EmptyState
            icon={Megaphone}
            title="No Meta ads found"
            description={
              hasDateFilter
                ? 'No ads or leads in this date range. Try a wider period or clear the date filter.'
                : 'Meta Lead Ads will appear here automatically as leads arrive from Facebook & Instagram.'
            }
          />
        </div>
      ) : (
        /* Master-Detail Grid */
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          {/* Left: Ads List */}
          <div className="flex flex-col gap-3">
            {items.map((ad) => {
              const isSelected = selectedAd?.key === ad.key;
              return (
                <button
                  key={ad.key}
                  type="button"
                  onClick={() => setSelectedKey(ad.key)}
                  className={cn(
                    'flex w-full flex-col gap-3 rounded-[16px] border bg-white p-4 text-left transition-all hover:border-slate-300 hover:shadow-[0_6px_18px_rgba(10,17,40,0.06)]',
                    isSelected
                      ? 'border-2 border-[#E0B04A] shadow-[0_6px_18px_rgba(10,17,40,0.06)]'
                      : 'border-[#E7EAF3]',
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#F5F6FA]">
                        <SourceIcon
                          source={
                            ad.platform === 'ig'
                              ? 'META_INSTAGRAM'
                              : ad.platform === 'wa'
                                ? 'META_WHATSAPP'
                                : 'META_FACEBOOK'
                          }
                          className="size-5"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[14.5px] font-bold text-[#0F172A]">{ad.adName}</div>
                        <div className="mt-0.5 truncate text-[12px] text-[#64748B]">
                          {[ad.campaignName, ad.adsetName].filter(Boolean).join(' · ') || 'Meta Instant Form'}
                        </div>
                      </div>
                    </div>

                    <span
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold',
                        ad.runStatus === 'RUNNING'
                          ? 'bg-[#E8F7EE] text-[#16A34A]'
                          : 'bg-[#F5F6FA] text-[#64748B]',
                      )}
                    >
                      {ad.runStatus === 'RUNNING' ? (
                        <>
                          <span className="size-1.5 rounded-full bg-[#16A34A]" /> Running
                        </>
                      ) : (
                        <>
                          <PauseCircle className="size-3" /> Done
                        </>
                      )}
                    </span>
                  </div>

                  {/* Quick metrics row */}
                  <div className="grid grid-cols-4 gap-2 rounded-xl bg-[#F5F6FA] px-3 py-2.5 text-[12px]">
                    <div>
                      <div className="text-[10.5px] text-[#64748B]">
                        {hasDateFilter ? 'Leads (period)' : 'Leads'}
                      </div>
                      <div className="font-bold text-[#0F172A]" title={metaLeadsTitle(ad)}>
                        {ad.totalLeads}{' '}
                        <span className="text-[10.5px] font-medium text-[#16A34A]">({ad.wonLeads} won)</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-[#64748B]">
                        {hasDateFilter ? 'Impr. (period)' : 'Impressions'}
                      </div>
                      <div className="font-bold text-[#0F172A]">{fmtNum(ad.insights?.impressions)}</div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-[#64748B]">
                        {hasDateFilter ? 'Clicks (period)' : 'Clicks / CTR'}
                      </div>
                      <div className="font-bold text-[#2563EB]">
                        {fmtNum(ad.insights?.clicks)}
                        {ad.insights?.ctr != null ? ` (${ad.insights.ctr}%)` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-[#64748B]">
                        {hasDateFilter ? 'Spend (period)' : 'Spend / per lead'}
                      </div>
                      <div className="font-bold text-[#0F172A]">
                        {fmtCurrency(ad.insights?.spend)}
                        {ad.insights?.costPerLead != null && (
                          <span
                            className="block text-[10.5px] font-medium text-[#64748B]"
                            title={
                              ad.insights.metaLeads != null
                                ? `Meta cost per lead (${ad.insights.metaLeads} lead(s) in Ads Manager for this period)`
                                : 'Meta cost per lead'
                            }
                          >
                            {fmtCurrency(ad.insights.costPerLead)} per lead (Meta)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-medium text-[#1A2C63]">
                    <span>{platformSummary(ad)}</span>
                    {ad.createdTime && <span className="text-[#64748B]">Created {formatDate(ad.createdTime)}</span>}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                    <span className={ad.lastLeadAt ? undefined : 'font-semibold text-rose-600'}>
                      {ad.lastLeadAt
                        ? `Latest lead: ${formatDateTime(ad.lastLeadAt)} (${timeAgo(ad.lastLeadAt)})`
                        : 'No leads yet'}
                    </span>
                    <span className="font-semibold text-[#1A2C63]">View insights →</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Selected Ad Insights & Every Lead Instance */}
          {selectedAd && (
            <AdInsightsPanel
              key={selectedAd.key}
              ad={selectedAd}
              inPeriod={hasDateFilter}
              analysisRange={hasDateFilter ? apiRange : undefined}
            />
          )}
        </div>
      )}
    </div>
  );
}

function AdInsightsPanel({
  ad,
  inPeriod,
  analysisRange,
}: {
  ad: MetaAdItem;
  inPeriod?: boolean;
  analysisRange?: { from?: string; to?: string };
}) {
  const [tab, setTab] = useState<'results' | 'setup' | 'ai'>('results');
  const { data: instances, isPending: instancesLoading } = useMetaAdInstances(
    ad.key,
    { adId: ad.adId, formId: ad.formId },
    analysisRange,
  );
  const adDetail = useMemo<MetaAdItem>(
    () => ({
      ...ad,
      leads: instances?.leads ?? [],
      duplicateEvents: instances?.duplicateEvents ?? [],
    }),
    [ad, instances],
  );
  const maxStage = Math.max(1, ...LEAD_STATUSES.map((s) => ad.byStatus[s] ?? 0));

  return (
    <div className="flex flex-col gap-4">
      {/* Navy Ad Header Card */}
      <div className="flex flex-col gap-3 rounded-[18px] bg-gradient-to-br from-[#1A2C63] to-[#0A1128] p-6 text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-semibold tracking-[0.06em] text-[#E0B04A] uppercase">
            ✦ AD INSIGHTS
          </span>
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
              ad.runStatus === 'RUNNING' ? 'bg-[#16A34A]/20 text-[#4ADE80]' : 'bg-white/10 text-[#9AA7C7]',
            )}
          >
            {ad.runStatus === 'RUNNING' ? '● Running' : 'Done'}
          </span>
        </div>

        <div className="text-[18px] leading-snug font-bold">{ad.adName}</div>

        <div className="grid grid-cols-2 gap-2 text-[11.5px] text-[#9AA7C7]">
          {ad.campaignName && (
            <div>
              <span className="block text-[10px] uppercase opacity-70">Campaign</span>
              <span className="font-medium text-white">{ad.campaignName}</span>
            </div>
          )}
          {ad.adsetName && (
            <div>
              <span className="block text-[10px] uppercase opacity-70">Ad Set</span>
              <span className="font-medium text-white">{ad.adsetName}</span>
            </div>
          )}
          {ad.forms.length > 0 && (
            <div>
              <span className="block text-[10px] uppercase opacity-70">Instant Forms</span>
              {ad.forms.map((f) => (
                <span key={f.name} className="block font-medium text-white">
                  {f.name} ({f.count})
                </span>
              ))}
            </div>
          )}
          <div>
            <span className="block text-[10px] uppercase opacity-70">Platforms (leads)</span>
            <span className="font-medium text-white">{platformSummary(ad)}</span>
          </div>
          <div>
            <span className="block text-[10px] uppercase opacity-70">First → latest lead</span>
            <span className="font-medium text-white">
              {ad.firstLeadAt
                ? `${formatDateTime(ad.firstLeadAt)} → ${formatDateTime(ad.lastLeadAt)}`
                : 'No leads yet'}
            </span>
          </div>
        </div>

        <div className="mt-1 grid grid-cols-3 gap-2 rounded-xl bg-white/10 p-3 text-center">
          <div title={metaLeadsTitle(ad)}>
            <div className="text-[18px] font-bold text-white">{ad.totalLeads}</div>
            <div className="text-[10.5px] text-[#9AA7C7]">{inPeriod ? 'Submissions' : 'Submissions'}</div>
          </div>
          <div>
            <div className="text-[18px] font-bold text-[#E0B04A]">{ad.conversionRate}%</div>
            <div className="text-[10.5px] text-[#9AA7C7]">Won Rate</div>
          </div>
          <div>
            <div className="text-[18px] font-bold text-white">
              {formatResponseMins(ad.avgResponseMinutes)}
            </div>
            <div className="text-[10.5px] text-[#9AA7C7]">Avg Response</div>
          </div>
        </div>
      </div>

      {ad.adId && <OtpField adId={ad.adId} />}

      {ad.adId && (
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'results', label: 'Results & leads' },
            { value: 'ai', label: 'AI review' },
            { value: 'setup', label: 'Ad setup' },
          ]}
          className="self-start"
        />
      )}

      {tab === 'ai' ? (
        ad.adId ? (
          <AdAiInsightsPanel adId={ad.adId} adName={ad.adName} dateRange={analysisRange} />
        ) : (
          <div className="rounded-[18px] border border-[#E7EAF3] bg-[#F5F6FA] p-4 text-[12px] text-[#64748B]">
            AI review needs a Meta Ad ID. Leads grouped only by form name cannot pull live ad
            delivery or run Gemini.
          </div>
        )
      ) : tab === 'setup' && ad.adId ? (
        <AdSetupView adId={ad.adId} />
      ) : (
        <>
          {/* Meta Marketing API Performance Metrics */}
          <div className="rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-[15px] font-semibold text-[#0F172A]">Meta Ad Performance</div>
                <div className="text-[12px] text-[#64748B]">
                  {ad.insights?.dateStart && ad.insights?.dateStop
                    ? inPeriod
                      ? `Meta figures for selected dates · ${formatDate(ad.insights.dateStart)} → ${formatDate(ad.insights.dateStop)}`
                      : `Meta figures, ${formatDate(ad.insights.dateStart)} → ${formatDate(ad.insights.dateStop)}`
                    : inPeriod
                      ? 'Meta Marketing API metrics for the date filter above'
                      : 'Impressions, reach, clicks, CTR, CPC, CPM & spend'}
                </div>
              </div>
              {ad.effectiveStatus && (
                <Badge tone={ad.effectiveStatus === 'ACTIVE' ? 'green' : 'gray'}>{ad.effectiveStatus}</Badge>
              )}
            </div>

            {!ad.adId || (ad.insights?.error && ad.insights.impressions === null) ? (
              <div className="rounded-xl border border-[#E7EAF3] bg-[#F5F6FA] p-3.5 text-[12px] leading-relaxed text-[#64748B]">
                <div className="font-semibold text-[#0F172A]">Live Meta Ad Insights unavailable</div>
                <p className="mt-1">
                  {!ad.adId
                    ? 'Meta did not include an Ad ID for these leads (they are grouped by Instant Form). To pull Impressions, Reach, Clicks, CTR, Spend, CPC & CPM, assign your Ad Account to the System User in Meta Business Manager and grant the ads_read permission to META_ACCESS_TOKEN.'
                    : `Meta Graph API returned: ${ad.insights?.error}. Ensure ads_read permission and Ad Account access are granted on META_ACCESS_TOKEN.`}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <InsightMetric label="Impressions" value={fmtNum(ad.insights?.impressions)} />
                <InsightMetric label="Reach" value={fmtNum(ad.insights?.reach)} />
                <InsightMetric
                  label="Clicks (Unique)"
                  value={
                    ad.insights?.clicks != null
                      ? `${fmtNum(ad.insights.clicks)}${ad.insights.uniqueClicks != null ? ` (${fmtNum(ad.insights.uniqueClicks)})` : ''}`
                      : '—'
                  }
                />
                <InsightMetric
                  label="CTR"
                  value={ad.insights?.ctr != null ? `${ad.insights.ctr}%` : '—'}
                  highlight
                />
                <InsightMetric label="Spend" value={fmtCurrency(ad.insights?.spend)} />
                <InsightMetric label="Cost / Lead" value={fmtCurrency(ad.insights?.costPerLead)} highlight />
                <InsightMetric label="CPC" value={fmtCurrency(ad.insights?.cpc)} />
                <InsightMetric label="CPM" value={fmtCurrency(ad.insights?.cpm)} />
                <InsightMetric
                  label="Frequency"
                  value={ad.insights?.frequency != null ? String(ad.insights.frequency) : '—'}
                />
              </div>
            )}
          </div>

          {/* Stage Funnel & Temperature Insights */}
          <div className="rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="text-[15px] font-semibold text-[#0F172A]">Stage & quality breakdown</div>
                <div className="text-[12px] text-[#64748B]">Every stage for leads from this ad</div>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge tone="red">Hot {ad.byTemp.HOT}</Badge>
                <Badge tone="amber">Warm {ad.byTemp.WARM}</Badge>
                <Badge tone="sky">Cold {ad.byTemp.COLD}</Badge>
              </div>
            </div>

            <div className="space-y-2">
              {LEAD_STATUSES.map((st) => {
                const count = ad.byStatus[st] ?? 0;
                const pct = Math.round((count / maxStage) * 100);
                return (
                  <div key={st} className="flex items-center gap-3 text-[12px]">
                    <span className="w-28 shrink-0 text-[#64748B]">{LEAD_STATUS[st].label}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#F5F6FA]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, background: LEAD_STATUS[st].color }}
                      />
                    </div>
                    <span className="w-7 text-right font-semibold text-[#0F172A]">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Every Lead Instance of this Ad */}
          <div className="rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="size-4 text-[#1A2C63]" />
                <div>
                  <div className="text-[15px] font-semibold text-[#0F172A]">
                    All lead instances (
                    {instancesLoading ? '…' : adLeadRows(adDetail).length})
                  </div>
                  <div className="text-[12px] text-[#64748B]">
                    Every enquiry from this ad, including duplicate form fills
                  </div>
                </div>
              </div>
            </div>

            <div className="flex max-h-[520px] flex-col gap-2.5 overflow-y-auto pr-1">
              {instancesLoading && (
                <div className="flex flex-col gap-2.5">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-[72px] w-full rounded-xl" />
                  ))}
                </div>
              )}
              {!instancesLoading &&
                adLeadRows(adDetail).map((row) => {
                if (row.kind === 'duplicate') {
                  const ev = row.event;
                  const name = ev.leadName ?? 'Lead';
                  const href = ev.leadId ? `/leads/${ev.leadId}` : undefined;
                  const inner = (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#FBF3DD] text-[11px] font-bold text-[#A8761B]">
                            {initials(name)}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#0F172A]">
                              {name}
                              {ev.previousEnquiredAt ? (
                                <span className="font-medium text-[#A8761B]">
                                  {' '}
                                  (duplicated {formatDateTime(ev.previousEnquiredAt)})
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-[#64748B]">
                              {ev.phone ? formatPhone(ev.phone) : 'Same phone as existing lead'}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3" /> Enquired: {formatDateTime(ev.receivedAt)}
                        </span>
                        <span>{timeAgo(ev.receivedAt)}</span>
                      </div>
                    </>
                  );
                  return href ? (
                    <Link
                      key={ev.id}
                      href={href}
                      className="flex flex-col gap-2 rounded-xl border border-[#F5E6C8] bg-[#FFFBF3]/80 p-3 transition-colors hover:border-[#E0B04A] hover:bg-white"
                    >
                      {inner}
                    </Link>
                  ) : (
                    <div
                      key={ev.id}
                      className="flex flex-col gap-2 rounded-xl border border-[#F5E6C8] bg-[#FFFBF3]/80 p-3"
                    >
                      {inner}
                    </div>
                  );
                }

                const l = row.lead;
                const enquired = l.consentAt ?? l.createdAt;
                const answers = l.metaAnswers ? Object.entries(l.metaAnswers) : [];
                return (
                  <Link
                    key={l.id}
                    href={`/leads/${l.id}`}
                    className="flex flex-col gap-2 rounded-xl border border-[#E7EAF3] bg-[#F5F6FA]/60 p-3 transition-colors hover:border-[#E0B04A] hover:bg-white"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#FBF3DD] text-[11px] font-bold text-[#A8761B]">
                          {initials(l.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#0F172A]">{l.name}</div>
                          <div className="text-[11px] text-[#64748B]">
                            {formatPhone(l.phone)} · {l.owner ? l.owner.name : 'Unassigned'}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <TemperatureBadge value={l.temperature} />
                        <LeadStatusBadge status={l.status} />
                      </div>
                    </div>

                    {answers.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {answers.slice(0, 4).map(([k, v]) => (
                          <span
                            key={k}
                            className="rounded-md border border-[#E7EAF3] bg-white px-2 py-0.5 text-[10.5px] text-[#0F172A]"
                          >
                            <span className="text-[#64748B]">{k.replace(/_/g, ' ')}:</span>{' '}
                            <strong>{humanize(String(v))}</strong>
                          </span>
                        ))}
                        {answers.length > 4 && (
                          <span className="px-1 text-[10.5px] font-medium text-[#2563EB]">
                            +{answers.length - 4} more
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" /> Enquired: {formatDateTime(enquired)}
                      </span>
                      <span>{timeAgo(enquired)}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function InsightMetric({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="rounded-xl bg-[#F5F6FA] px-3 py-2.5">
      <div className="text-[10.5px] font-medium text-[#64748B]">{label}</div>
      <div className={cn('mt-0.5 text-[14px] font-bold', highlight ? 'text-[#1A2C63]' : 'text-[#0F172A]')}>
        {value}
      </div>
    </div>
  );
}

function MetaDateFilter({
  preset,
  from,
  to,
  onPresetChange,
  onFromChange,
  onToChange,
  onClear,
}: {
  preset: DatePreset;
  from: string;
  to: string;
  onPresetChange: (v: DatePreset) => void;
  onFromChange: (v: string) => void;
  onToChange: (v: string) => void;
  onClear: () => void;
}) {
  const activeLabel = DATE_PRESETS.find((p) => p.value === preset)?.label ?? 'Any time';

  return (
  <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border bg-white px-3 text-[12px] transition-colors outline-none',
            preset
              ? 'border-[#E0B04A] bg-[#FDF8EC] text-[#0F172A]'
              : 'border-[#E7EAF3] text-[#64748B] hover:border-slate-300',
          )}
        >
          <Calendar className="size-3.5 text-[#94A3B8]" />
          <span>Date:</span>
          <span className="font-semibold text-[#0F172A]">{activeLabel}</span>
          <ChevronDown className="ml-0.5 size-3.5 text-[#94A3B8]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-72 min-w-[180px] overflow-y-auto rounded-xl border border-[#E7EAF3] bg-white p-1.5 shadow-[0_8px_24px_rgba(10,17,40,0.08)]"
      >
        {DATE_PRESETS.map((opt) => (
          <DropdownMenuItem
            key={opt.value || '__all__'}
            onSelect={() => onPresetChange(opt.value)}
            className={cn(
              'flex items-center justify-between rounded-lg px-2.5 py-2 text-[12.5px] font-medium',
              preset === opt.value
                ? 'bg-[#FBF3DD] font-semibold text-[#0A1128] data-[highlighted]:bg-[#FBF3DD]'
                : 'text-[#0F172A] data-[highlighted]:bg-[#F5F6FA]',
            )}
          >
            <span>{opt.label}</span>
            {preset === opt.value && <Check className="size-3.5 text-[#A8761B]" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>

    {preset === 'custom' && (
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="date"
          aria-label="From date"
          value={from}
          onChange={(e) => onFromChange(e.target.value)}
          className="h-[34px] rounded-[10px] border border-[#E7EAF3] bg-white px-2.5 text-[12px] font-medium text-[#0F172A] outline-none focus:border-[#E0B04A]"
        />
        <span className="text-[11px] text-[#94A3B8]">to</span>
        <input
          type="date"
          aria-label="To date"
          value={to}
          onChange={(e) => onToChange(e.target.value)}
          className="h-[34px] rounded-[10px] border border-[#E7EAF3] bg-white px-2.5 text-[12px] font-medium text-[#0F172A] outline-none focus:border-[#E0B04A]"
        />
      </div>
    )}

    {preset && (
      <button
        type="button"
        onClick={onClear}
        className="inline-flex h-[34px] items-center gap-1 rounded-[10px] px-2 text-[12px] font-medium text-[#64748B] hover:text-[#0F172A]"
      >
        <X className="size-3.5" /> Clear dates
      </button>
    )}
  </>
  );
}

function MetaAdsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[130px] rounded-[18px]" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Skeleton className="h-[460px] rounded-[18px]" />
        <Skeleton className="h-[460px] rounded-[18px]" />
      </div>
    </div>
  );
}

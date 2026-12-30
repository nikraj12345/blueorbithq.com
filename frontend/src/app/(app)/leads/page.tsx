'use client';

import {
  Calendar,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Download,
  MapPin,
  Megaphone,
  Plus,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AssignDialog } from '@/components/leads/assign-dialog';
import { LeadStatusBadge, TemperatureBadge } from '@/components/leads/lead-badges';
import { LeadFormDialog } from '@/components/leads/lead-form-dialog';
import { Badge } from '@/components/ui/badge';
import { SourceIcon } from '@/components/ui/brand-icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/form-controls';
import { Avatar, EmptyState, SegmentedTabs, Skeleton } from '@/components/ui/misc';
import { downloadFile, errorMessage, type QueryParams } from '@/lib/api';
import { useUser } from '@/lib/auth';
import {
  LEAD_SOURCE,
  LEAD_SOURCES,
  LEAD_STATUS,
  LEAD_STATUSES,
  PIPELINE,
  TEMPERATURE,
} from '@/lib/constants';
import {
  formatDateTime,
  humanize,
  leadBudget,
  formatFollowUp,
  formatPhone,
  initials,
  timeAgo,
} from '@/lib/format';
import { can } from '@/lib/permissions';
import {
  LEADS_PAGE_SIZE,
  useAssignable,
  useLeadCounts,
  useLeadsInfinite,
  useLeadsStatusCounts,
} from '@/lib/queries';
import { useNearScrollEndHandler } from '@/lib/use-infinite-scroll';
import type { LeadListItem, LeadStatus } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';
import { useUrlState } from '@/lib/use-url-state';
import { computeDateBounds, DATE_PRESETS, type DatePreset } from '@/lib/date-range';
import { cn } from '@/lib/utils';

const KEYS = [
  'view',
  'mode',
  'q',
  'status',
  'source',
  'temperature',
  'ownerId',
  'dateRange',
  'from',
  'to',
  'sort',
  'page',
] as const;
type View = 'open' | 'new' | 'followUp' | 'overdue' | 'unassigned' | 'won' | 'lost' | 'all';

const STAGE_DOT_COLORS: Record<LeadStatus, string> = {
  NEW: '#2563EB',
  CONTACTED: '#7C3AED',
  QUALIFIED: '#6366F1',
  VISIT_SCHEDULED: '#D97706',
  VISIT_DONE: '#F59E0B',
  NEGOTIATION: '#A8761B',
  WON: '#16A34A',
  LOST: '#DC2626',
};

function viewParams(view: View): QueryParams {
  switch (view) {
    case 'new':
      return { status: 'NEW' };
    case 'followUp':
      return { followUp: 'today', sort: 'followUp' };
    case 'overdue':
      return { followUp: 'overdue', sort: 'followUp' };
    case 'unassigned':
      return { ownerId: 'unassigned', stage: 'open' };
    case 'won':
      return { status: 'WON', sort: 'updated' };
    case 'lost':
      return { status: 'LOST', sort: 'updated' };
    case 'all':
      return {};
    default:
      return { stage: 'open' };
  }
}

export default function LeadsPage() {
  return (
    <Suspense>
      <LeadsScreen />
    </Suspense>
  );
}

function LeadsScreen() {
  const user = useUser();
  const router = useRouter();
  const [state, setState] = useUrlState(KEYS);
  const [search, setSearch] = useState(state.q);
  const debouncedSearch = useDebounced(search);
  const [addOpen, setAddOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const canAssign = can.assignLeads(user.role);
  const showOwner = user.role !== 'SALES';
  const counts = useLeadCounts();
  const assignable = useAssignable(showOwner);

  const view: View = (state.view as View) || (state.status ? 'all' : 'open');
  const displayMode: 'Pipeline' | 'List' = state.mode === 'list' ? 'List' : 'Pipeline';
  const datePreset = (state.dateRange || '') as DatePreset;

  useEffect(() => {
    if (debouncedSearch !== state.q) setState({ q: debouncedSearch });
  }, [debouncedSearch, state.q, setState]);

  const params = useMemo<QueryParams>(() => {
    const base = viewParams(view);
    const dateBounds = computeDateBounds(datePreset, state.from, state.to);
    return {
      ...base,
      q: state.q || undefined,
      status: state.status || base.status,
      source: state.source || undefined,
      temperature: state.temperature || undefined,
      ownerId: state.ownerId || base.ownerId,
      createdFrom: dateBounds.from,
      createdTo: dateBounds.to,
      sort: state.sort || base.sort,
      pageSize: LEADS_PAGE_SIZE,
    };
  }, [view, state, datePreset]);

  const {
    data,
    isLoading,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useLeadsInfinite(params);

  const statusCounts = useLeadsStatusCounts(params, displayMode === 'Pipeline');

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const leadsScrollRootRef = useRef<HTMLDivElement>(null);
  const scrollLoadEnabled = !!hasNextPage && !isLoading;
  const onScrollLoadMore = useNearScrollEndHandler(loadMore, scrollLoadEnabled);

  const paramsKey = JSON.stringify(params);
  const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() });
  const selected = selection.key === paramsKey ? selection.ids : new Set<string>();
  const setSelected = (next: Set<string> | ((s: Set<string>) => Set<string>)) =>
    setSelection({ key: paramsKey, ids: typeof next === 'function' ? next(selected) : next });

  const tabs = [
    { value: 'open' as const, label: 'Open', count: counts.data?.open },
    { value: 'new' as const, label: 'New', count: counts.data?.new },
    { value: 'followUp' as const, label: 'Follow-up today', count: counts.data?.followUpToday },
    ...(can.seeUnassigned(user.role)
      ? [
          {
            value: 'unassigned' as const,
            label: 'Unassigned',
            count: counts.data?.unassigned,
            tone: 'red' as const,
          },
        ]
      : []),
    { value: 'won' as const, label: 'Won' },
    { value: 'lost' as const, label: 'Lost' },
    { value: 'all' as const, label: 'All' },
  ];

  const hasFilters = !!(
    state.q ||
    state.status ||
    state.source ||
    state.temperature ||
    state.ownerId ||
    state.dateRange ||
    state.from ||
    state.to
  );
  const items = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data?.pages]);
  const total = data?.pages[0]?.total ?? 0;
  const allSelected = items.length > 0 && items.every((l) => selected.has(l.id));

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFile('/leads/export', { ...params, page: undefined, pageSize: undefined }, 'leads.csv');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const panelChrome =
    'min-h-0 flex-1 rounded-[18px] border border-[#E7EAF3] bg-white shadow-[0_1px_2px_rgba(10,17,40,0.04)]';

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4 overflow-hidden">
      {/* Toolbar matching reference UI */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Pipeline / List segmented control */}
          <div className="inline-flex gap-0.5 rounded-[10px] border border-[#E7EAF3] bg-[#F5F6FA] p-[3px]">
            {(['Pipeline', 'List'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setState({ mode: m === 'List' ? 'list' : null, page: null })}
                className={cn(
                  'rounded-[8px] px-3 py-1.5 text-[12px] font-medium transition-colors',
                  displayMode === m
                    ? 'bg-white font-semibold text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                    : 'text-[#64748B] hover:text-[#0F172A]',
                )}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Search box */}
          <div className="relative min-w-[210px] sm:w-[240px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#94A3B8]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, locality…"
              className="h-[34px] rounded-[10px] border-[#E7EAF3] bg-white pl-8 text-[12px]"
            />
          </div>

          {/* Source filter dropdown */}
          <FilterDropdown
            label="Source"
            value={state.source}
            onChange={(v) => setState({ source: v || null })}
            options={[
              { value: '', label: 'All' },
              ...LEAD_SOURCES.map((s) => ({ value: s, label: LEAD_SOURCE[s].short })),
            ]}
          />

          {/* Assigned filter dropdown */}
          {showOwner && (
            <FilterDropdown
              label="Assigned"
              value={state.ownerId}
              onChange={(v) => setState({ ownerId: v || null })}
              options={[
                { value: '', label: 'Everyone' },
                ...(assignable.data?.map((u) => ({ value: u.id, label: u.name })) ?? []),
              ]}
            />
          )}

          {/* Temp filter dropdown */}
          <FilterDropdown
            label="Temp"
            value={state.temperature}
            onChange={(v) => setState({ temperature: v || null })}
            options={[
              { value: '', label: 'Any' },
              ...Object.entries(TEMPERATURE).map(([k, v]) => ({ value: k, label: v.label })),
            ]}
          />

          {/* Date filter dropdown */}
          <FilterDropdown
            label="Date"
            icon={<Calendar className="size-3.5 text-[#94A3B8]" />}
            value={datePreset}
            onChange={(v) =>
              setState({
                dateRange: v || null,
                ...(v !== 'custom' ? { from: null, to: null } : {}),
              })
            }
            options={DATE_PRESETS}
          />

          {datePreset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="From date"
                value={state.from}
                onChange={(e) => setState({ from: e.target.value || null })}
                className="h-[34px] rounded-[10px] border border-[#E7EAF3] bg-white px-2.5 text-[12px] font-medium text-[#0F172A] outline-none focus:border-[#E0B04A]"
              />
              <span className="text-[11px] text-[#94A3B8]">to</span>
              <input
                type="date"
                aria-label="To date"
                value={state.to}
                onChange={(e) => setState({ to: e.target.value || null })}
                className="h-[34px] rounded-[10px] border border-[#E7EAF3] bg-white px-2.5 text-[12px] font-medium text-[#0F172A] outline-none focus:border-[#E0B04A]"
              />
            </div>
          )}

          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('');
                setState({
                  q: null,
                  status: null,
                  source: null,
                  temperature: null,
                  ownerId: null,
                  dateRange: null,
                  from: null,
                  to: null,
                });
              }}
            >
              <X className="size-3.5" /> Clear
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {can.exportLeads(user.role) && (
            <button
              type="button"
              onClick={exportCsv}
              disabled={exporting}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#E7EAF3] bg-white px-3.5 text-[12.5px] font-semibold text-[#0F172A] transition-colors hover:border-slate-300 hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              <Download className="size-3.5" /> {exporting ? 'Exporting…' : 'Export'}
            </button>
          )}
          {can.createLeads(user.role) && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#E0B04A] px-3.5 text-[12.5px] font-semibold text-[#0A1128] transition-colors hover:bg-[#C89732]"
            >
              <Plus className="size-3.5" /> Add lead
            </button>
          )}
        </div>
      </div>

      {/* Quick Filter Tabs */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={view}
          onChange={(v) =>
            setState({ view: v === 'open' ? null : v, status: null, ownerId: null, sort: null })
          }
          items={tabs}
        />
        {displayMode === 'List' && (
          <FilterDropdown
            label="Stage"
            value={state.status}
            onChange={(v) => setState({ status: v || null })}
            options={[
              { value: '', label: 'All stages' },
              ...LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS[s].label })),
            ]}
          />
        )}
      </div>

      {/* Bulk assign bar */}
      {canAssign && selected.size > 0 && (
        <div className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-[#E0B04A]/40 bg-[#FBF3DD] px-4 py-2.5 text-sm">
          <span className="font-semibold text-[#0A1128]">{selected.size} selected</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button size="sm" onClick={() => setAssignOpen(true)}>
              <UserCheck /> Assign
            </Button>
          </div>
        </div>
      )}

      {displayMode === 'Pipeline' ? (
        <div className={cn('flex min-h-0 flex-1 flex-col overflow-hidden', panelChrome)}>
          {isLoading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-[14px]" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={hasFilters ? 'No leads match these filters' : 'No leads here'}
              description={
                view === 'overdue'
                  ? 'Nothing overdue. Great work!'
                  : hasFilters
                    ? 'Try removing a filter or searching for something else.'
                    : 'New Meta leads will appear here as soon as they arrive.'
              }
            />
          ) : (
            <>
              <div className="flex h-0 min-h-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain">
                <KanbanBoard
                  items={items}
                  statusCounts={statusCounts.data}
                  isFetching={isFetching && !isFetchingNextPage}
                  onOpenLead={(id) => router.push(`/leads/${id}`)}
                  onAddLead={() => setAddOpen(true)}
                  showAddLead={can.createLeads(user.role)}
                  onColumnScroll={onScrollLoadMore}
                />
              </div>
              <LeadsScrollFooter
                loaded={items.length}
                total={total}
                isLoadingMore={isFetchingNextPage}
                hasMore={!!hasNextPage}
              />
            </>
          )}
        </div>
      ) : (
        <div
          ref={leadsScrollRootRef}
          onScroll={onScrollLoadMore}
          className={cn(
            'h-0 min-h-0 flex-1 overflow-y-auto overscroll-y-contain',
            panelChrome,
          )}
        >
          {isLoading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-[14px]" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={hasFilters ? 'No leads match these filters' : 'No leads here'}
              description={
                view === 'overdue'
                  ? 'Nothing overdue. Great work!'
                  : hasFilters
                    ? 'Try removing a filter or searching for something else.'
                    : 'New Meta leads will appear here as soon as they arrive.'
              }
            />
          ) : (
            <div className={cn('px-5 py-4 transition-opacity', isFetching && 'opacity-60')}>
            <table className="w-full min-w-[820px] border-collapse">
              <thead className="sticky top-0 z-10 bg-white">
                <tr className="border-b border-[#E7EAF3] text-left text-[10px] font-semibold tracking-[0.06em] text-[#94A3B8] uppercase">
                  {canAssign && (
                    <th className="w-9 px-2 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        className="accent-brand-700 size-4"
                        checked={allSelected}
                        onChange={() =>
                          setSelected(allSelected ? new Set() : new Set(items.map((l) => l.id)))
                        }
                      />
                    </th>
                  )}
                  <th className="px-2.5 py-2.5">LEAD</th>
                  <th className="px-2.5 py-2.5">SOURCE & META DATA</th>
                  <th className="px-2.5 py-2.5">REQUIREMENT & BUDGET</th>
                  <th className="px-2.5 py-2.5">TEMP</th>
                  <th className="px-2.5 py-2.5">STAGE</th>
                  {showOwner && <th className="px-2.5 py-2.5">OWNER</th>}
                  <th className="px-2.5 py-2.5">NEXT FOLLOW-UP</th>
                  <th className="px-2.5 py-2.5 text-right">ENQUIRED TIMING</th>
                </tr>
              </thead>
              <tbody>
                {items.map((l) => {
                  const receivedAt = l.consentAt ?? l.createdAt;
                  const answerCount = l.metaAnswers ? Object.keys(l.metaAnswers).length : 0;
                  return (
                    <tr
                      key={l.id}
                      onClick={() => router.push(`/leads/${l.id}`)}
                      className={cn(
                        'cursor-pointer border-b border-[#F5F6FA] transition-colors last:border-none hover:bg-[#F5F6FA]',
                        selected.has(l.id) && 'bg-[#FBF3DD]/60',
                      )}
                    >
                      {canAssign && (
                        <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${l.name}`}
                            className="accent-brand-700 size-4"
                            checked={selected.has(l.id)}
                            onChange={() =>
                              setSelected((s) => {
                                const n = new Set(s);
                                if (n.has(l.id)) n.delete(l.id);
                                else n.add(l.id);
                                return n;
                              })
                            }
                          />
                        </td>
                      )}
                      <td className="px-2.5 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#FBF3DD] text-[11.5px] font-semibold text-[#A8761B]">
                            {initials(l.name)}
                          </div>
                          <div>
                            <div className="font-semibold text-[#0F172A]">{l.name}</div>
                            <div className="text-[11px] text-[#64748B]">{formatPhone(l.phone)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-2.5 py-3">
                        <div className="flex items-center gap-2">
                          <SourceIcon source={l.source} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-medium text-[#0F172A]">
                              <span>{LEAD_SOURCE[l.source].short}</span>
                              {l.metaIsOrganic !== null && (
                                <span className="rounded bg-[#EDF0F7] px-1.5 py-px text-[10px] font-semibold text-[#1A2C63]">
                                  {l.metaIsOrganic ? 'Organic' : 'Paid'}
                                </span>
                              )}
                            </div>
                            {(l.metaCampaignName || l.metaFormName || l.metaAdName) && (
                              <div
                                className="max-w-[200px] truncate text-[11px] text-[#64748B]"
                                title={[l.metaCampaignName, l.metaAdsetName, l.metaAdName, l.metaFormName]
                                  .filter(Boolean)
                                  .join(' · ')}
                              >
                                {[l.metaCampaignName, l.metaAdName || l.metaFormName]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            )}
                            {answerCount > 0 && (
                              <div className="text-[10.5px] font-medium text-[#2563EB]">
                                {answerCount} Meta form {answerCount === 1 ? 'answer' : 'answers'}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-2.5 py-3">
                        <div className="max-w-[180px] truncate font-medium text-[#0F172A]">
                          {[humanize(l.configuration), humanize(l.location || l.city)]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                        {leadBudget(l) && (
                          <div className="mt-0.5">
                            <Badge tone="gold">{leadBudget(l)}</Badge>
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-3">
                        <TemperatureBadge value={l.temperature} />
                      </td>
                      <td className="px-2.5 py-3">
                        <LeadStatusBadge status={l.status} />
                      </td>
                      {showOwner && (
                        <td className="px-2.5 py-3">
                          {l.owner ? (
                            <span className="flex items-center gap-1.5 whitespace-nowrap text-[#0F172A]">
                              <Avatar name={l.owner.name} size="sm" />
                              <span className="font-medium">{l.owner.name.split(' ')[0]}</span>
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-[#DC2626]">Unassigned</span>
                          )}
                        </td>
                      )}
                      <td className="px-2.5 py-3 text-[12px] font-medium whitespace-nowrap text-[#64748B]">
                        {l.nextFollowUpAt ? formatFollowUp(l.nextFollowUpAt) : '—'}
                      </td>
                      <td className="px-2.5 py-3 text-right whitespace-nowrap">
                        <div className="text-[12px] font-medium text-[#0F172A]">
                          {formatDateTime(receivedAt)}
                        </div>
                        <div className="text-[11px] text-[#94A3B8]">{timeAgo(receivedAt)}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}

          {!isLoading && items.length > 0 && (
            <LeadsScrollFooter
              loaded={items.length}
              total={total}
              isLoadingMore={isFetchingNextPage}
              hasMore={!!hasNextPage}
            />
          )}
        </div>
      )}

      <LeadFormDialog open={addOpen} onOpenChange={setAddOpen} />
      <AssignDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        leadIds={[...selected]}
        onDone={() => setSelected(new Set())}
      />
    </div>
  );
}

function LeadsScrollFooter({
  loaded,
  total,
  isLoadingMore,
  hasMore,
}: {
  loaded: number;
  total: number;
  isLoadingMore: boolean;
  hasMore: boolean;
}) {
  return (
    <div className="flex min-h-10 shrink-0 flex-col items-center justify-center gap-1 border-t border-[#F5F6FA] py-3 text-center text-[12px] text-[#64748B]">
      {isLoadingMore ? (
        <span>Loading more leads…</span>
      ) : hasMore ? (
        <span>
          Showing {loaded} of {total} · scroll down for 20 more
        </span>
      ) : total > 0 ? (
        <span>All {total} leads loaded</span>
      ) : null}
    </div>
  );
}

function KanbanBoard({
  items,
  statusCounts,
  isFetching,
  onOpenLead,
  onAddLead,
  showAddLead,
  onColumnScroll,
}: {
  items: LeadListItem[];
  statusCounts?: Record<LeadStatus, number>;
  isFetching: boolean;
  onOpenLead: (id: string) => void;
  onAddLead: () => void;
  showAddLead: boolean;
  onColumnScroll: (e: React.UIEvent<HTMLElement>) => void;
}) {
  return (
    <div
      className={cn(
        'flex h-full min-h-0 w-max items-stretch gap-3.5 p-3 pb-2 transition-opacity',
        isFetching && 'opacity-60',
      )}
    >
      {PIPELINE.map((st) => {
        const colLeads = items.filter((l) => l.status === st);
        return (
          <div
            key={st}
            className="flex h-full min-h-0 w-[265px] min-w-[265px] shrink-0 flex-col overflow-hidden rounded-[16px] bg-[#EDF0F7] p-3"
          >
            <div className="flex shrink-0 items-center gap-2 px-1 py-0.5 pb-2.5">
              <span className="size-2 shrink-0 rounded-full" style={{ background: STAGE_DOT_COLORS[st] }} />
              <span className="text-[13px] font-semibold text-[#0F172A]">{LEAD_STATUS[st].label}</span>
              <span
                className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#64748B]"
                title={
                  statusCounts && statusCounts[st] > colLeads.length
                    ? `${colLeads.length} loaded · ${statusCounts[st]} total`
                    : undefined
                }
              >
                {statusCounts?.[st] ?? colLeads.length}
              </span>
              {showAddLead && (
                <button
                  type="button"
                  onClick={onAddLead}
                  title={`Add lead to ${LEAD_STATUS[st].label}`}
                  className="ml-auto text-[16px] font-semibold text-[#64748B] hover:text-[#0F172A]"
                >
                  +
                </button>
              )}
            </div>

            <div
              className="flex h-0 min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-y-contain pr-0.5"
              onScroll={onColumnScroll}
            >
            {colLeads.map((l) => {
              const receivedAt = l.consentAt ?? l.createdAt;
              const isMeta = l.source.startsWith('META_');
              return (
                <div
                  key={l.id}
                  onClick={() => onOpenLead(l.id)}
                  className="flex cursor-pointer flex-col gap-2.5 rounded-[14px] border border-[#E7EAF3] bg-white p-3.5 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_8px_24px_rgba(10,17,40,0.08)]"
                >
                  <div className="flex items-center gap-2">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#FBF3DD] text-[11.5px] font-semibold text-[#A8761B]">
                      {initials(l.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-[#0F172A]">{l.name}</div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
                        <SourceIcon source={l.source} className="size-3.5" />
                        <span className="truncate">{LEAD_SOURCE[l.source].short}</span>
                      </div>
                    </div>
                  </div>

                  {(l.configuration || l.location || l.city) && (
                    <div className="flex items-center gap-1.5 text-[12px] text-[#64748B]">
                      <MapPin className="size-3.5 shrink-0 text-[#94A3B8]" />
                      <span className="truncate">
                        {[humanize(l.configuration), humanize(l.location || l.city)]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                  )}

                  {isMeta && (l.metaCampaignName || l.metaAdName || l.metaFormName) && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-[#F5F6FA] px-2 py-1 text-[11px] text-[#1A2C63]">
                      <Megaphone className="size-3 shrink-0 text-[#2563EB]" />
                      <span className="truncate font-medium">
                        {l.metaCampaignName || l.metaAdName || l.metaFormName}
                      </span>
                    </div>
                  )}

                  {(leadBudget(l) || l.temperature) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {leadBudget(l) && <Badge tone="gold">{leadBudget(l)}</Badge>}
                      <TemperatureBadge value={l.temperature} />
                    </div>
                  )}

                  {/* When the person enquired, not when the CRM imported it */}
                  <div className="flex items-center gap-1.5 text-[11px] text-[#64748B]" title="Enquiry time">
                    <Clock className="size-3 shrink-0" />
                    <span className="font-medium text-[#0F172A]">{formatDateTime(receivedAt)}</span>
                    <span className="ml-auto whitespace-nowrap">{timeAgo(receivedAt)}</span>
                  </div>

                  <div className="h-px bg-[#E7EAF3]" />

                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                    {l.owner ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <div className="flex size-[22px] items-center justify-center rounded-full bg-[#E8F7EE] text-[8.5px] font-semibold text-[#16A34A]">
                          {initials(l.owner.name)}
                        </div>
                        <span className="max-w-[75px] truncate font-medium">
                          {l.owner.name.split(' ')[0]}
                        </span>
                      </div>
                    ) : (
                      <span className="shrink-0 font-semibold text-[#DC2626]">Unassigned</span>
                    )}
                    {l.nextFollowUpAt && (
                      <span className="text-right font-medium">
                        Follow-up: {formatFollowUp(l.nextFollowUpAt)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FilterDropdown({
  label,
  value,
  options,
  onChange,
  icon,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  icon?: React.ReactNode;
}) {
  const activeOption = options.find((o) => o.value === value) ?? options[0];
  const isFiltered = value !== '';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border bg-white px-3 text-[12px] transition-colors outline-none',
            isFiltered
              ? 'border-[#E0B04A] bg-[#FDF8EC] text-[#0F172A]'
              : 'border-[#E7EAF3] text-[#64748B] hover:border-slate-300',
          )}
        >
          {icon}
          <span>{label}:</span>
          <span className="font-semibold text-[#0F172A]">{activeOption?.label ?? 'All'}</span>
          <ChevronDown className="ml-0.5 size-3.5 shrink-0 text-[#94A3B8]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-72 min-w-[180px] overflow-y-auto rounded-xl border border-[#E7EAF3] bg-white p-1.5 shadow-[0_8px_24px_rgba(10,17,40,0.08)]"
      >
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <DropdownMenuItem
              key={opt.value || '__all__'}
              onSelect={() => onChange(opt.value)}
              className={cn(
                'flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-medium',
                selected
                  ? 'bg-[#FBF3DD] font-semibold text-[#0A1128] data-[highlighted]:bg-[#FBF3DD]'
                  : 'text-[#0F172A] data-[highlighted]:bg-[#F5F6FA]',
              )}
            >
              <span className="truncate">{opt.label}</span>
              {selected && <Check className="size-3.5 shrink-0 text-[#A8761B]" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

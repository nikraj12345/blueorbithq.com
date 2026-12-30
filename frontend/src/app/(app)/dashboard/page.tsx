'use client';

import { ArrowRight, Briefcase, Building2, CalendarCheck, ClipboardList, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SourceIcon } from '@/components/ui/brand-icons';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { ACTIVITY_LABEL, LEAD_SOURCE, LEAD_STATUS, PIPELINE } from '@/lib/constants';
import { formatFollowUp, formatPhone, initials, timeAgo, readableNote } from '@/lib/format';
import { useDashboard } from '@/lib/queries';
import type { DashboardSummary } from '@/lib/types';
import { cn } from '@/lib/utils';

const PIPELINE_COLORS: Record<string, string> = {
  NEW: '#2563EB',
  CONTACTED: '#7C3AED',
  QUALIFIED: '#6366F1',
  VISIT_SCHEDULED: '#D97706',
  VISIT_DONE: '#F59E0B',
  NEGOTIATION: '#E0B04A',
  WON: '#16A34A',
};

export default function DashboardPage() {
  const { data, isLoading } = useDashboard();
  if (isLoading || !data) return <DashboardSkeleton />;
  return <DashboardBody data={data} />;
}

function DashboardBody({ data }: { data: DashboardSummary }) {
  const { leads, properties } = data;
  const [trendRange, setTrendRange] = useState<'7D' | '14D'>('14D');

  const totalProperties = properties.forSale + properties.forRent;
  const trendData = leads ? (trendRange === '7D' ? leads.trend.slice(-7) : leads.trend) : [];
  const totalLeadsAll = leads
    ? Math.max(
        1,
        leads.byStatus.reduce((sum, s) => sum + s.count, 0),
      )
    : 1;
  const wonCount = leads?.byStatus.find((s) => s.status === 'WON')?.count ?? 0;
  const convRate = ((wonCount / totalLeadsAll) * 100).toFixed(1);

  return (
    <div className="flex flex-col gap-[18px]">
      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/properties"
          className="flex flex-col gap-[14px] rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)] transition-all hover:-translate-y-0.5 hover:border-slate-300"
        >
          <div className="flex items-center justify-between">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[#E8F0FE] text-[#2563EB]">
              <Building2 className="size-5" />
            </div>
            <span className="rounded-full bg-[#E8F7EE] px-[9px] py-[3px] text-[11px] font-medium text-[#16A34A]">
              {properties.booked} in offer stage
            </span>
          </div>
          <div>
            <div className="text-[30px] leading-[1.15] font-bold tracking-[-0.02em] text-[#0F172A]">
              {totalProperties.toLocaleString('en-IN')}
            </div>
            <div className="mt-0.5 text-[13px] font-medium text-[#64748B]">
              Open mandates ({properties.forSale} permanent · {properties.forRent} contract)
            </div>
          </div>
        </Link>

        {leads && (
          <>
            <Link
              href="/leads"
              className="flex flex-col gap-[14px] rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)] transition-all hover:-translate-y-0.5 hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <div className="flex size-10 items-center justify-center rounded-xl bg-[#F1EAFF] text-[#7C3AED]">
                  <Users className="size-5" />
                </div>
                <span className="rounded-full bg-[#E8F7EE] px-[9px] py-[3px] text-[11px] font-medium text-[#16A34A]">
                  ↑ {leads.newToday} new today
                </span>
              </div>
              <div>
                <div className="text-[30px] leading-[1.15] font-bold tracking-[-0.02em] text-[#0F172A]">
                  {leads.activeLeads}
                </div>
                <div className="mt-0.5 text-[13px] font-medium text-[#64748B]">Active leads</div>
              </div>
            </Link>

            <Link
              href="/leads?view=won"
              className="flex flex-col gap-[14px] rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)] transition-all hover:-translate-y-0.5 hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <div className="flex size-10 items-center justify-center rounded-xl bg-[#FBF3DD] text-[#A8761B]">
                  <Briefcase className="size-5" />
                </div>
                <span className="rounded-full bg-[#FBF3DD] px-[9px] py-[3px] text-[11px] font-medium text-[#A8761B]">
                  {leads.newThisMonth} new this mo
                </span>
              </div>
              <div>
                <div className="text-[30px] leading-[1.15] font-bold tracking-[-0.02em] text-[#0F172A]">
                  {leads.wonThisMonth}
                </div>
                <div className="mt-0.5 text-[13px] font-medium text-[#64748B]">Placements won · this month</div>
              </div>
            </Link>

            <Link
              href="/leads?view=followUp"
              className="flex flex-col gap-[14px] rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)] transition-all hover:-translate-y-0.5 hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <div className="flex size-10 items-center justify-center rounded-xl bg-[#E8F7EE] text-[#16A34A]">
                  <CalendarCheck className="size-5" />
                </div>
                <span className="rounded-full bg-[#FEF3E0] px-[9px] py-[3px] text-[11px] font-medium text-[#D97706]">
                  Today
                </span>
              </div>
              <div>
                <div className="text-[30px] leading-[1.15] font-bold tracking-[-0.02em] text-[#0F172A]">
                  {leads.followUpsToday}
                </div>
                <div className="mt-0.5 text-[13px] font-medium text-[#64748B]">Follow-ups due today</div>
              </div>
            </Link>
          </>
        )}
      </div>

      {leads && (
        <>
          {/* Mid Grid: Trend + Pipeline */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="rounded-[18px] border border-[#E7EAF3] bg-white px-6 py-[22px] shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[16px] font-semibold text-[#0F172A]">Lead inflow</div>
                  <div className="mt-0.5 text-[12px] text-[#64748B]">
                    New enquiries across Meta, website & direct sources (IST)
                  </div>
                </div>
                <div className="inline-flex gap-0.5 rounded-[10px] bg-[#F5F6FA] p-[3px]">
                  {(['7D', '14D'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setTrendRange(r)}
                      className={cn(
                        'rounded-[8px] px-3 py-1.5 text-[12px] font-medium transition-colors',
                        trendRange === r
                          ? 'bg-white font-semibold text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                          : 'text-[#64748B] hover:text-[#0F172A]',
                      )}
                    >
                      {r === '7D' ? '7 Days' : '14 Days'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="text-[26px] font-bold text-[#0F172A]">{leads.newThisMonth}</span>
                  <span className="rounded-full bg-[#E8F7EE] px-[9px] py-[3px] text-[11px] font-medium text-[#16A34A]">
                    +{leads.newToday} today
                  </span>
                </div>
                <div className="flex items-center gap-4 text-[12px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-[#0F1B3D]" />
                    New leads
                  </span>
                  {leads.unassigned > 0 && (
                    <Link
                      href="/leads?view=unassigned"
                      className="inline-flex items-center gap-1.5 font-medium text-[#DC2626] hover:underline"
                    >
                      <span className="size-2 rounded-full bg-[#DC2626]" />
                      {leads.unassigned} unassigned
                    </Link>
                  )}
                </div>
              </div>

              <div className="h-[195px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData} margin={{ left: -24, right: 4, top: 4 }}>
                    <CartesianGrid vertical={false} stroke="#E7EAF3" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(d: string) =>
                        new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                      }
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#F5F6FA' }}
                      labelFormatter={(d) =>
                        new Date(String(d)).toLocaleDateString('en-IN', {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                        })
                      }
                      formatter={(v) => [v, 'New leads']}
                      contentStyle={{ borderRadius: 12, border: '1px solid #E7EAF3', fontSize: 12 }}
                    />
                    <Bar dataKey="count" fill="#0F1B3D" radius={[5, 5, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-[18px] border border-[#E7EAF3] bg-white px-6 py-[22px] shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[16px] font-semibold text-[#0F172A]">Lead pipeline</div>
                  <div className="mt-0.5 text-[12px] text-[#64748B]">
                    {leads.activeLeads} active leads by stage
                  </div>
                </div>
                <Link
                  href="/leads"
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#E7EAF3] bg-white px-3.5 text-[12.5px] font-semibold text-[#0F172A] transition-colors hover:border-slate-300 hover:bg-[#F8FAFC]"
                >
                  Open board <ArrowRight className="size-3.5" />
                </Link>
              </div>

              <div className="space-y-2.5">
                {PIPELINE.map((s) => {
                  const count = leads.byStatus.find((b) => b.status === s)?.count ?? 0;
                  const max = Math.max(
                    1,
                    ...PIPELINE.map((st) => leads.byStatus.find((b) => b.status === st)?.count ?? 0),
                  );
                  const pct = Math.round((count / max) * 100);
                  return (
                    <Link key={s} href={`/leads?status=${s}`} className="group block">
                      <div className="mb-1 flex justify-between text-[12.5px] font-medium">
                        <span className="text-[#0F172A] group-hover:text-[#1A2C63]">
                          {LEAD_STATUS[s].label}
                        </span>
                        <span className="font-bold text-[#0F172A]">{count}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#F5F6FA]">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, background: PIPELINE_COLORS[s] ?? LEAD_STATUS[s].color }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>

              <div className="mt-4 rounded-[10px] bg-[#E8F7EE] px-3 py-2.5 text-[12px] font-medium text-[#16A34A]">
                Lead → won conversion is <strong>{convRate}%</strong> across{' '}
                {leads.byStatus.reduce((n, s) => n + s.count, 0)} visible leads
              </div>
            </div>
          </div>

          {/* Bottom Grid: Follow-ups due today, Lead Sources, Team Activity */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="rounded-[18px] border border-[#E7EAF3] bg-white px-6 py-[22px] shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[16px] font-semibold text-[#0F172A]">Follow-ups due today</div>
                  <div className="mt-0.5 text-[12px] text-[#64748B]">
                    {leads.followUpsToday} scheduled today
                  </div>
                </div>
                <span className="rounded-full bg-[#FEF3E0] px-[9px] py-[3px] text-[11px] font-semibold text-[#D97706]">
                  {leads.dueToday.length}
                </span>
              </div>

              {leads.dueToday.length === 0 ? (
                <EmptyState
                  icon={CalendarCheck}
                  title="All caught up"
                  description="No follow-ups due right now."
                  className="py-8"
                />
              ) : (
                <div className="flex flex-col gap-1">
                  {leads.dueToday.slice(0, 6).map((l) => (
                    <Link
                      key={l.id}
                      href={`/leads/${l.id}`}
                      className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-[#F5F6FA]"
                    >
                      <div className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[#FBF3DD] text-[12px] font-semibold text-[#A8761B]">
                        {initials(l.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-[#0F172A]">{l.name}</div>
                        <div className="truncate text-[11.5px] text-[#64748B]">
                          {formatPhone(l.phone)}
                          {l.owner ? ` · ${l.owner.name}` : ''}
                        </div>
                      </div>
                      <span className="rounded-full bg-[#F5F6FA] px-[9px] py-[3px] text-[11px] font-medium whitespace-nowrap text-[#64748B]">
                        {formatFollowUp(l.nextFollowUpAt)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-[18px] border border-[#E7EAF3] bg-white px-6 py-[22px] shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[16px] font-semibold text-[#0F172A]">Lead sources</div>
                  <div className="mt-0.5 text-[12px] text-[#64748B]">Last 30 days</div>
                </div>
                <Link
                  href="/leads"
                  className="inline-flex h-8 items-center rounded-[10px] border border-[#E7EAF3] bg-white px-3 text-[12px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  Filter
                </Link>
              </div>

              {leads.bySource.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-[#64748B]">No leads in the last 30 days.</p>
              ) : (
                <div className="space-y-3">
                  {leads.bySource.map((s) => {
                    const total = leads.bySource.reduce((a, b) => a + b.count, 0);
                    const pct = total ? Math.round((s.count / total) * 100) : 0;
                    return (
                      <Link
                        key={s.source}
                        href={`/leads?source=${s.source}`}
                        className="block rounded-lg p-1 transition-colors hover:bg-[#F5F6FA]"
                      >
                        <div className="mb-1 flex items-center justify-between text-[12.5px]">
                          <span className="flex items-center gap-2 font-medium text-[#0F172A]">
                            <SourceIcon source={s.source} />
                            {LEAD_SOURCE[s.source].short}
                          </span>
                          <span className="font-semibold text-[#0F172A]">
                            {s.count} <span className="font-normal text-[#94A3B8]">· {pct}%</span>
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-[#F5F6FA]">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, background: LEAD_SOURCE[s.source].color }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-[18px] border border-[#E7EAF3] bg-white px-6 py-[22px] shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[16px] font-semibold text-[#0F172A]">Team activity</div>
                  <div className="mt-0.5 text-[12px] text-[#64748B]">Real-time updates</div>
                </div>
                <span className="rounded-full bg-[#E8F7EE] px-[9px] py-[3px] text-[11px] font-medium text-[#16A34A]">
                  ● Live
                </span>
              </div>

              {leads.recentActivities.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-[#64748B]">No recent activity yet.</p>
              ) : (
                <div className="flex flex-col gap-1">
                  {leads.recentActivities.slice(0, 6).map((a) => (
                    <Link
                      key={a.id}
                      href={`/leads/${a.lead.id}`}
                      className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-[#F5F6FA]"
                    >
                      <span
                        className="size-[9px] shrink-0 rounded-full"
                        style={{
                          background:
                            a.type === 'CONVERTED'
                              ? '#16A34A'
                              : a.type === 'CALL'
                                ? '#2563EB'
                                : a.type === 'WHATSAPP'
                                  ? '#16A34A'
                                  : a.type === 'CREATED'
                                    ? '#E0B04A'
                                    : '#7C3AED',
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium text-[#0F172A]">
                          {a.actor?.name ? `${a.actor.name.split(' ')[0]} · ` : ''}
                          {ACTIVITY_LABEL[a.type]} · {a.lead.name}
                        </div>
                        <div className="truncate text-[11.5px] text-[#64748B]">
                          {a.content ? readableNote(a.content) : 'Lead updated'}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] text-[#94A3B8]">{timeAgo(a.createdAt)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Team Performance Table for Managers/Admins */}
          {leads.team && (
            <div className="rounded-[18px] border border-[#E7EAF3] bg-white px-6 py-[22px] shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <div className="text-[16px] font-semibold text-[#0F172A]">Team performance</div>
                  <div className="mt-0.5 text-[12px] text-[#64748B]">
                    Open pipeline and results this month
                  </div>
                </div>
              </div>
              {leads.team.length === 0 ? (
                <EmptyState icon={ClipboardList} title="No team members yet" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b border-[#E7EAF3] text-left text-[10px] font-semibold tracking-[0.06em] text-[#94A3B8] uppercase">
                        <th className="px-2.5 py-2">Member</th>
                        <th className="px-2.5 py-2 text-right">Open</th>
                        <th className="px-2.5 py-2 text-right">New (month)</th>
                        <th className="px-2.5 py-2 text-right">In visits</th>
                        <th className="px-2.5 py-2 text-right">Overdue</th>
                        <th className="px-2.5 py-2 text-right">Won</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leads.team.map((t) => (
                        <tr
                          key={t.user.id}
                          className="border-b border-[#F5F6FA] last:border-none hover:bg-[#F5F6FA]"
                        >
                          <td className="px-2.5 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="flex size-8 items-center justify-center rounded-full bg-[#EDF0F7] text-[11.5px] font-semibold text-[#1A2C63]">
                                {initials(t.user.name)}
                              </div>
                              <div>
                                <div className="font-semibold text-[#0F172A]">{t.user.name}</div>
                                {t.user.teamLead && (
                                  <div className="text-[11px] text-[#64748B]">
                                    Reports to {t.user.teamLead}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-2.5 py-3 text-right font-medium text-[#0F172A]">{t.open}</td>
                          <td className="px-2.5 py-3 text-right text-[#64748B]">{t.newThisMonth}</td>
                          <td className="px-2.5 py-3 text-right text-[#64748B]">{t.visits}</td>
                          <td className="px-2.5 py-3 text-right">
                            <span
                              className={cn(
                                'rounded-full px-2 py-0.5 text-[11px] font-medium',
                                t.overdue > 0 ? 'bg-[#FDECEC] text-[#DC2626]' : 'bg-[#F5F6FA] text-[#64748B]',
                              )}
                            >
                              {t.overdue}
                            </span>
                          </td>
                          <td className="px-2.5 py-3 text-right font-semibold text-[#16A34A]">{t.won}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[130px] rounded-[18px]" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Skeleton className="h-[320px] rounded-[18px]" />
        <Skeleton className="h-[320px] rounded-[18px]" />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Skeleton className="h-[280px] rounded-[18px]" />
        <Skeleton className="h-[280px] rounded-[18px]" />
        <Skeleton className="h-[280px] rounded-[18px]" />
      </div>
    </div>
  );
}

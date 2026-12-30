'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SegmentedTabs } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { Loading, money, num, Panel, pretty, useReport, type Metrics } from './shared';

interface Daily {
  currency: string;
  items: (Metrics & { date: string })[];
  total: Metrics;
}

const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortDate = (d: string) => day.format(new Date(d));

/** One measure per chart, so each has a single honest axis. */
function DailyChart({
  title,
  data,
  dataKey,
  format,
}: {
  title: string;
  data: Daily['items'];
  dataKey: 'spend' | 'leads' | 'costPerLead';
  format: (n: number) => string;
}) {
  return (
    <Panel title={title}>
      <div className="h-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#EEF1F7" />
            <XAxis
              dataKey="date"
              tickFormatter={shortDate}
              tick={{ fontSize: 11, fill: '#64748B' }}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />
            <YAxis
              width={56}
              tickFormatter={format}
              tick={{ fontSize: 11, fill: '#64748B' }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: '#F5F6FA' }}
              labelFormatter={(d) => shortDate(String(d))}
              formatter={(v) => [format(Number(v)), title]}
            />
            <Bar
              dataKey={dataKey}
              fill="#2a52be"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
              animationDuration={900}
              animationEasing="ease-out"
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

export function Trends({ days, adId }: { days: number; adId: string }) {
  const { data, error } = useReport<Daily>('daily', { days, adId: adId || undefined });
  const [table, setTable] = useState(false);
  if (!data) return <Loading error={error} />;
  const rupees = (n: number) => money(n, data.currency);
  const t = data.total;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          ['Spend', rupees(t.spend)],
          ['Leads', num(t.leads)],
          ['Cost per lead', money(t.costPerLead, data.currency)],
          ['Impressions', num(t.impressions)],
          ['Click rate', t.ctr === null ? '—' : `${t.ctr}%`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-[16px] border border-[#E7EAF3] bg-white p-4">
            <p className="text-[11.5px] text-[#64748B]">{label}</p>
            <p className="text-[22px] font-bold text-[#0F172A]">{value}</p>
          </div>
        ))}
      </div>
      <DailyChart title="Spend per day" data={data.items} dataKey="spend" format={rupees} />
      <DailyChart title="Leads per day" data={data.items} dataKey="leads" format={num} />
      <DailyChart
        title="Cost per lead (days with leads)"
        data={data.items}
        dataKey="costPerLead"
        format={rupees}
      />
      <button
        type="button"
        onClick={() => setTable((v) => !v)}
        className="self-start text-[12.5px] font-semibold text-[#2563EB]"
      >
        {table ? 'Hide' : 'Show'} day-by-day table
      </button>
      {table && (
        <Panel title="Day by day">
          <MetricsTable
            first="Date"
            currency={data.currency}
            rows={data.items.map((i) => ({ ...i, label: shortDate(i.date) })).reverse()}
          />
        </Panel>
      )}
    </div>
  );
}

function MetricsTable({
  first,
  rows,
  currency,
  hideLeads,
}: {
  first: string;
  rows: (Metrics & { label: string })[];
  currency: string;
  hideLeads?: boolean;
}) {
  return (
    <Table>
      <THead>
        <TR>
          {[first, 'Spend', 'Impressions', 'Clicks', 'Click rate', 'Leads', 'Cost per lead'].map((h) => (
            <TH key={h}>{h}</TH>
          ))}
        </TR>
      </THead>
      <TBody>
        {rows.map((r) => (
          <TR key={r.label}>
            <TD className="font-medium whitespace-nowrap">{r.label}</TD>
            <TD>{money(r.spend, currency)}</TD>
            <TD>{num(r.impressions)}</TD>
            <TD>{num(r.clicks)}</TD>
            <TD>{r.ctr === null ? '—' : `${r.ctr}%`}</TD>
            <TD>{hideLeads ? '—' : num(r.leads)}</TD>
            <TD>{hideLeads ? '—' : money(r.costPerLead, currency)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

const BY = [
  { value: 'age', label: 'Age' },
  { value: 'gender', label: 'Gender' },
  { value: 'platform', label: 'Platform' },
  { value: 'placement', label: 'Placement' },
  { value: 'region', label: 'Region' },
  { value: 'hour', label: 'Hour' },
] as const;
type By = (typeof BY)[number]['value'];

const label = (by: By, raw: string) => {
  if (by === 'age' || by === 'region') return raw;
  if (by === 'hour') return raw.slice(0, 5);
  return raw.split(' · ').map(pretty).join(' · ');
};

export function Breakdowns({ days, adId }: { days: number; adId: string }) {
  const [by, setBy] = useState<By>('age');
  const { data, error } = useReport<{
    currency: string;
    leadsReported: boolean;
    items: (Metrics & { label: string })[];
  }>('breakdown', { by, days, adId: adId || undefined });
  const rows = (data?.items ?? []).map((i) => ({ ...i, label: label(by, i.label) }));
  const max = Math.max(1, ...rows.map((r) => r.spend));
  return (
    <div className="flex flex-col gap-4">
      <SegmentedTabs value={by} onChange={(v) => setBy(v as By)} items={[...BY]} className="self-start" />
      {!data ? (
        <Loading error={error} />
      ) : (
        <>
          <Panel title="Where the money went" hint="Spend, with cost per lead beside it">
            <ul className="space-y-1.5">
              {rows.map((r) => (
                <li
                  key={r.label}
                  className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_auto] items-center gap-3 text-[12px]"
                >
                  <span className="truncate text-[#64748B]" title={r.label}>
                    {r.label}
                  </span>
                  <span className="h-2.5 rounded-full bg-[#F5F6FA]">
                    <span
                      className="motion-safe:animate-grow-x block h-full origin-left rounded-full bg-[#2a52be] transition-[width] duration-700"
                      style={{ width: `${(r.spend / max) * 100}%` }}
                    />
                  </span>
                  <span className="text-right font-semibold whitespace-nowrap text-[#0F172A]">
                    {money(r.spend, data.currency)}
                    {data.leadsReported && (
                      <span className="ml-2 font-normal text-[#64748B]">
                        {r.leads ? `${money(r.costPerLead, data.currency)}/lead` : 'no leads'}
                      </span>
                    )}
                  </span>
                </li>
              ))}
              {rows.length === 0 && (
                <li className="text-[13px] text-[#64748B]">No delivery in this period.</li>
              )}
            </ul>
          </Panel>
          <Panel
            title="Details"
            hint={data.leadsReported ? undefined : 'Meta does not report leads for this breakdown'}
          >
            <MetricsTable
              first={BY.find((b) => b.value === by)!.label}
              rows={rows}
              currency={data.currency}
              hideLeads={!data.leadsReported}
            />
          </Panel>
        </>
      )}
    </div>
  );
}

interface Video {
  adId: string;
  name: string;
  impressions: number;
  plays: number;
  thruPlays: number;
  p25: number;
  p50: number;
  p75: number;
  p100: number;
  avgSeconds: number;
}

export function VideoReport({ days }: { days: number }) {
  const { data, error } = useReport<{ items: Video[] }>('video', { days });
  if (!data) return <Loading error={error} />;
  if (!data.items.length)
    return <Panel title="No video plays in this period">Only video ads appear here.</Panel>;
  return (
    <div className="flex flex-col gap-4">
      {data.items.map((v) => (
        <Panel
          key={v.adId}
          title={v.name}
          hint={`${num(v.plays)} plays · average watch ${v.avgSeconds}s · ${num(v.thruPlays)} ThruPlays (15s or to the end)`}
        >
          <ul className="space-y-1.5">
            {(
              [
                ['Started', v.plays],
                ['Watched 25%', v.p25],
                ['Watched 50%', v.p50],
                ['Watched 75%', v.p75],
                ['Watched to end', v.p100],
              ] as const
            ).map(([name, count]) => {
              const pct = (count / v.plays) * 100;
              return (
                <li
                  key={name}
                  className="grid grid-cols-[120px_minmax(0,1fr)_110px] items-center gap-3 text-[12px]"
                >
                  <span className="text-[#64748B]">{name}</span>
                  <span className="h-2.5 rounded-full bg-[#F5F6FA]">
                    <span
                      className="motion-safe:animate-grow-x block h-full origin-left rounded-full bg-[#2a52be] transition-[width] duration-700"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </span>
                  <span className="text-right font-semibold text-[#0F172A]">
                    {num(count)} <span className="font-normal text-[#64748B]">({pct.toFixed(1)}%)</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      ))}
    </div>
  );
}

'use client';

import { useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { FeatureUnavailable } from '@/components/layout/feature-unavailable';
import { Select } from '@/components/ui/form-controls';
import { Skeleton } from '@/components/ui/misc';
import { api, errorMessage, type QueryParams } from '@/lib/api';
import { isIntegrationUnavailable } from '@/lib/integration-errors';
import { formatDate } from '@/lib/format';

export interface Metrics {
  spend: number;
  impressions: number;
  clicks: number;
  leads: number;
  ctr: number | null;
  costPerLead: number | null;
}

export interface Parent {
  id: string;
  name: string;
  status: string | null;
  dailyBudget: number | null;
}

export interface ReportAd extends Metrics {
  id: string;
  name: string;
  status: string;
  createdTime: string;
  campaign: Parent | null;
  adset: Parent | null;
  crmLeads: number;
}

export const useReport = <T,>(path: string, query?: QueryParams) =>
  useQuery({
    queryKey: ['meta', 'reports', path, query],
    queryFn: () => api<T>(`/integrations/meta/reports/${path}`, { query }),
    refetchInterval: 60_000,
    retry: false,
  });

export const useOverview = (days: number) =>
  useReport<{ currency: string; since: string; until: string; ads: ReportAd[] }>('overview', { days });

export const money = (n: number | null | undefined, currency = 'INR') =>
  n === null || n === undefined
    ? '—'
    : new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);

export const num = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : n.toLocaleString('en-IN');

export const pretty = (v: string) =>
  v
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

export function Panel({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
      <h3 className="text-[15px] font-semibold text-[#0F172A]">{title}</h3>
      {hint && <p className="text-[12px] text-[#64748B]">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Loading({ error }: { error: unknown }) {
  if (error) {
    if (isIntegrationUnavailable(error)) {
      return (
        <FeatureUnavailable
          code="503"
          icon={BarChart3}
          title="Ad reports unavailable"
          description={
            errorMessage(error) +
            ' Connect Meta in Settings or use a deployment with reporting credentials configured.'
          }
          compact
        />
      );
    }
    return (
      <p className="rounded-[18px] border border-rose-200 bg-rose-50 p-4 text-[13px] text-rose-700">
        {errorMessage(error)}
      </p>
    );
  }
  return <Skeleton className="h-[300px] rounded-[18px]" />;
}

export function AdSelect({
  ads,
  value,
  onChange,
  all,
  label,
}: {
  ads: ReportAd[];
  value: string;
  onChange: (v: string) => void;
  all?: string;
  label: string;
}) {
  return (
    <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{all ?? label}</option>
      {ads.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name.slice(0, 70)} ({pretty(a.status)}, created {formatDate(a.createdTime)}, {money(a.spend)})
        </option>
      ))}
    </Select>
  );
}

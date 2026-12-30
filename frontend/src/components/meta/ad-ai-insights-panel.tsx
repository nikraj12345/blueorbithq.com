'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Lightbulb,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { api } from '@/lib/api';
import type { AdAdvice } from '@/lib/ai-insight-types';
import { formatDateTime, formatINR, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

interface AdInsightReport {
  id: string;
  adId: string;
  adName: string;
  createdAt: string;
  nextRunAt: string;
  model: string;
  metrics: {
    delivery: {
      impressions: number | null;
      ctr: number | null;
      spend: number | null;
      costPerLead: number | null;
    };
    crm: { totalLeads: number; neverContacted: number; unassigned: number };
    analysisPeriod?: { since: string; until: string } | 'lifetime';
  };
  advice: AdAdvice;
}

interface AdInsightResponse {
  configured: boolean;
  model: string;
  running: boolean;
  lastError: string | null;
  report: AdInsightReport | null;
}

const VERDICT: Record<AdAdvice['verdict'], { label: string; tone: 'green' | 'blue' | 'amber' | 'red' }> =
  {
    SCALE: { label: 'Scale', tone: 'green' },
    KEEP: { label: 'Keep', tone: 'blue' },
    FIX: { label: 'Fix', tone: 'amber' },
    PAUSE: { label: 'Pause', tone: 'red' },
  };

const num = (v: number | null | undefined) =>
  v == null ? '—' : v.toLocaleString('en-IN');

export function AdAiInsightsPanel({
  adId,
  adName,
  dateRange,
}: {
  adId: string;
  adName: string;
  dateRange?: { from?: string; to?: string };
}) {
  const qc = useQueryClient();
  const queryKey = ['ai-insights', 'ad', adId, dateRange?.from ?? '', dateRange?.to ?? ''];

  const { data, isLoading, isFetching } = useQuery({
    queryKey,
    queryFn: () => api<AdInsightResponse>(`/integrations/meta/ai-insights/ad/${adId}`),
    refetchInterval: (q) => (q.state.data?.running ? 4000 : false),
  });

  const run = useMutation({
    mutationFn: (force: boolean) =>
      api<{ started: boolean; skipped?: boolean }>(
        `/integrations/meta/ai-insights/ad/${encodeURIComponent(adId)}/run`,
        {
          method: 'POST',
          query: {
            adName,
            force: force ? 'true' : undefined,
            from: dateRange?.from,
            to: dateRange?.to,
          },
        },
      ),
    onSuccess: (r) => {
      if (r.skipped) {
        toast.message('Report is still fresh', {
          description: 'Use “Force refresh” to analyse again now.',
        });
        return;
      }
      toast.success('Gemini is analysing this ad…');
      void qc.invalidateQueries({ queryKey });
    },
    onError: (e) => toast.error(e.message),
  });

  if (isLoading || !data) {
    return <Skeleton className="h-48 rounded-[18px]" />;
  }

  if (!data.configured) {
    return (
      <div className="rounded-[18px] border border-[#E7EAF3] bg-white p-5">
        <EmptyState
          icon={Sparkles}
          title="AI insights not configured"
          description="Add GEMINI_API_KEY in backend/.env and restart the API. Meta token is also required."
        />
      </div>
    );
  }

  const report = data.report;
  const busy = run.isPending || data.running;

  return (
    <div className="flex flex-col gap-3 rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[15px] font-semibold text-[#0F172A]">
            <Sparkles className="size-4 text-[#A8761B]" />
            Gemini ad review
          </div>
          <p className="mt-0.5 max-w-md text-[12px] leading-relaxed text-[#64748B]">
            What is outperforming, what to improve, and why metrics may look low — using Meta delivery
            + your CRM leads (no names or phone numbers sent).
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            size="sm"
            variant="secondary"
            loading={busy}
            disabled={busy}
            onClick={() => run.mutate(false)}
          >
            <RefreshCw className="size-3.5" />
            {report ? 'Refresh' : 'Analyse'}
          </Button>
          {report && (
            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              disabled={busy}
              onClick={() => run.mutate(true)}
            >
              Force
            </Button>
          )}
        </div>
      </div>

      {data.lastError && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
          {data.lastError}
        </p>
      )}

      {!report ? (
        <div className="rounded-xl bg-[#F5F6FA] px-4 py-6 text-center text-[12px] text-[#64748B]">
          {busy
            ? 'Gemini is reviewing this ad…'
            : 'No report yet. Tap Analyse to generate advice for this ad.'}
        </div>
      ) : (
        <AdAdviceCompact report={report} stale={isFetching && !busy} />
      )}

      <p className="text-[11px] text-[#94A3B8]">
        Model: {data.model}.{' '}
        <Link href="/ai-insights" className="font-medium text-[#2563EB] hover:underline">
          Open all AI insights
        </Link>
      </p>
    </div>
  );
}

function AdAdviceCompact({ report, stale }: { report: AdInsightReport; stale?: boolean }) {
  const { advice } = report;
  const verdict = VERDICT[advice.verdict];
  const period =
    report.metrics.analysisPeriod &&
    report.metrics.analysisPeriod !== 'lifetime' &&
    typeof report.metrics.analysisPeriod === 'object'
      ? `${report.metrics.analysisPeriod.since} → ${report.metrics.analysisPeriod.until}`
      : null;

  return (
    <div
      className={cn(
        'flex flex-col gap-3 transition-opacity',
        stale && 'opacity-70',
      )}
    >
      <div className="rounded-xl bg-gradient-to-br from-[#1A2C63] to-[#0A1128] p-4 text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={verdict.tone}>{verdict.label}</Badge>
              <span className="text-[11px] text-[#9AA7C7]">Health {advice.score}/100</span>
            </div>
            <h3 className="mt-2 text-[15px] font-bold leading-snug">{advice.headline}</h3>
            <p className="mt-1 text-[12px] leading-relaxed text-[#C3CCE2]">{advice.summary}</p>
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-[11px] sm:grid-cols-6">
          {[
            ['Impressions', num(report.metrics.delivery.impressions)],
            ['CTR', report.metrics.delivery.ctr == null ? '—' : `${report.metrics.delivery.ctr}%`],
            ['Spend', formatINR(report.metrics.delivery.spend)],
            ['CPL', formatINR(report.metrics.delivery.costPerLead)],
            ['CRM leads', num(report.metrics.crm.totalLeads)],
            ['Not called', num(report.metrics.crm.neverContacted)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-white/10 px-2 py-1.5">
              <dt className="text-[#9AA7C7]">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[10px] text-[#9AA7C7]">
          Generated {timeAgo(report.createdAt)} · {report.model}
          {period ? ` · period ${period}` : ''}
          {' · '}next auto check after {formatDateTime(report.nextRunAt)}
        </p>
      </div>

      {advice.whatsWorking.length > 0 && (
        <Section title="What is working" icon={CheckCircle2} tone="green">
          <ul className="space-y-1.5">
            {advice.whatsWorking.map((w) => (
              <li key={w} className="flex gap-2 text-[12px] text-[#0F172A]">
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-[#16A34A]" />
                {w}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {advice.problems.length > 0 && (
        <Section title="Needs improvement" icon={TriangleAlert} tone="amber">
          <ul className="space-y-2">
            {advice.problems.map((p) => (
              <li key={p.title} className="text-[12px]">
                <p className="font-semibold text-[#0F172A]">
                  {p.title}{' '}
                  <Badge tone={p.impact === 'HIGH' ? 'red' : p.impact === 'MEDIUM' ? 'amber' : 'gray'}>
                    {p.impact.toLowerCase()}
                  </Badge>
                </p>
                <p className="mt-0.5 text-[#64748B]">{p.evidence}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {advice.actions.length > 0 && (
        <Section title="Do this next" icon={Lightbulb} tone="gold">
          <ol className="list-none space-y-2">
            {advice.actions.slice(0, 4).map((a, i) => (
              <li key={a.title} className="rounded-lg border border-[#E7EAF3] bg-[#F5F6FA]/80 p-3 text-[12px]">
                <p className="font-semibold text-[#0F172A]">
                  {i + 1}. {a.title}{' '}
                  <span className="font-normal text-[#64748B]">({a.area.replace('_', ' ').toLowerCase()})</span>
                </p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[#64748B]">
                  {a.steps.slice(0, 3).map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </Section>
      )}
    </div>
  );
}

function Section({
  title,
  icon: Icon,
  tone,
  children,
}: {
  title: string;
  icon: typeof Sparkles;
  tone: 'green' | 'amber' | 'gold';
  children: React.ReactNode;
}) {
  const iconCls =
    tone === 'green' ? 'text-[#16A34A]' : tone === 'amber' ? 'text-[#D97706]' : 'text-[#A8761B]';
  return (
    <div>
      <h4 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-[#0F172A]">
        <Icon className={cn('size-3.5', iconCls)} />
        {title}
      </h4>
      {children}
    </div>
  );
}
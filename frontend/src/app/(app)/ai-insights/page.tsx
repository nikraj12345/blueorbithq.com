'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, Lightbulb, RefreshCw, Sparkles, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FeatureUnavailable } from '@/components/layout/feature-unavailable';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { isForbidden, isIntegrationUnavailable } from '@/lib/integration-errors';
import { useUser } from '@/lib/auth';
import type { Tone } from '@/lib/constants';
import { formatDateTime, formatINR, timeAgo } from '@/lib/format';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';

interface Report {
  id: string;
  adId: string;
  adName: string;
  createdAt: string;
  nextRunAt: string;
  metrics: {
    delivery: {
      impressions: number | null;
      ctr: number | null;
      spend: number | null;
      costPerLead: number | null;
    };
    crm: { totalLeads: number; neverContacted: number; unassigned: number };
  };
  advice: {
    verdict: 'SCALE' | 'KEEP' | 'FIX' | 'PAUSE';
    score: number;
    headline: string;
    summary: string;
    whatsWorking: string[];
    problems: { title: string; evidence: string; impact: 'HIGH' | 'MEDIUM' | 'LOW' }[];
    actions: { title: string; area: string; steps: string[]; expectedEffect: string }[];
    creativeIdeas: { headline: string; primaryText: string }[];
    watchNext: string[];
  };
}

interface Overview {
  configured: boolean;
  model: string;
  intervalHours: number;
  running: boolean;
  lastError: string | null;
  reports: Report[];
}

const VERDICT: Record<Report['advice']['verdict'], { label: string; tone: Tone }> = {
  SCALE: { label: 'Scale it up', tone: 'green' },
  KEEP: { label: 'Keep running', tone: 'blue' },
  FIX: { label: 'Needs fixes', tone: 'amber' },
  PAUSE: { label: 'Pause it', tone: 'red' },
};
const IMPACT: Record<'HIGH' | 'MEDIUM' | 'LOW', Tone> = { HIGH: 'red', MEDIUM: 'amber', LOW: 'gray' };
const num = (v: number | null) => (v == null ? '—' : v.toLocaleString('en-IN'));

export default function AiInsightsPage() {
  const user = useUser();
  const qc = useQueryClient();
  const [adId, setAdId] = useState('');
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['ai-insights'],
    queryFn: () => api<Overview>('/integrations/meta/ai-insights'),
    refetchInterval: (q) => (q.state.data?.running ? 4000 : 60_000),
    retry: false,
  });
  const run = useMutation({
    mutationFn: () => api('/integrations/meta/ai-insights/run', { method: 'POST' }),
    onSuccess: () => {
      toast.success('Checking for ads that are due');
      setTimeout(() => void qc.invalidateQueries({ queryKey: ['ai-insights'] }), 1500);
    },
    onError: (e) => toast.error(e.message),
  });

  if (!can.viewMetaAds(user.role)) {
    return (
      <FeatureUnavailable
        code="403"
        icon={Sparkles}
        title="AI Insights not available"
        description="Only admins and team leads can open this page. Ask your admin if you need access."
      />
    );
  }

  if (isLoading) return <Skeleton className="h-96 rounded-[18px]" />;

  if (isError || !data) {
    if (isForbidden(error)) {
      return (
        <FeatureUnavailable
          code="403"
          icon={Sparkles}
          title="AI Insights not available"
          description="Your account doesn’t have permission to view AI Insights."
        />
      );
    }
    if (isIntegrationUnavailable(error)) {
      return (
        <FeatureUnavailable
          code="503"
          icon={Sparkles}
          title="AI Insights unavailable"
          description={
            errorMessage(error) +
            ' On demo hosting, add GEMINI_API_KEY and Meta credentials on the API, or use seeded sample insights from Meta Ads.'
          }
        />
      );
    }
    return (
      <FeatureUnavailable
        code="503"
        icon={Sparkles}
        title="Couldn’t load AI Insights"
        description={errorMessage(error)}
      />
    );
  }

  const report = data.reports.find((r) => r.adId === adId) ?? data.reports[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-slate-500">
          Running ads are reviewed once every {data.intervalHours} hours by {data.model}. Only totals are
          sent, never lead names or phone numbers.
        </p>
        {can.manageIntegrations(user.role) && data.configured && (
          <Button variant="secondary" onClick={() => run.mutate()} loading={run.isPending || data.running}>
            <RefreshCw /> Check now
          </Button>
        )}
      </div>

      {data.lastError && (
        <Card className="border-red-200 bg-[#fdecec] p-4 text-[#dc2626]">{data.lastError}</Card>
      )}

      {!report ? (
        <Card>
          <EmptyState
            icon={Sparkles}
            title={
              !data.configured
                ? 'Add your Gemini API key to switch this on'
                : data.running
                  ? 'Analysing your running ads…'
                  : 'No report yet'
            }
            description={
              !data.configured
                ? 'Put the key after GEMINI_API_KEY= in backend/.env, then restart the API.'
                : 'Reports appear here for ads that are currently active in Meta.'
            }
          />
        </Card>
      ) : (
        <>
          {data.reports.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {data.reports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setAdId(r.adId)}
                  className={cn(
                    'max-w-full truncate rounded-full border px-4 py-2 text-[12.5px] font-semibold',
                    r.id === report.id
                      ? 'border-brand-900 bg-brand-900 text-white'
                      : 'border-slate-200 bg-white text-slate-500',
                  )}
                >
                  {r.adName}
                </button>
              ))}
            </div>
          )}
          <ReportView report={report} />
        </>
      )}
    </div>
  );
}

function ReportView({ report }: { report: Report }) {
  const advice = report.advice ?? ({} as Report['advice']);
  const delivery = report.metrics?.delivery;
  const crm = report.metrics?.crm;
  const verdict = VERDICT[advice.verdict ?? 'KEEP'];
  const stats = [
    ['Impressions', num(delivery?.impressions ?? null)],
    ['Click rate', delivery?.ctr == null ? '—' : `${delivery.ctr.toFixed(2)}%`],
    ['Spend', formatINR(delivery?.spend)],
    ['Cost per lead', formatINR(delivery?.costPerLead)],
    ['Leads in CRM', num(crm?.totalLeads ?? null)],
    ['Not contacted', num(crm?.neverContacted ?? null)],
  ];
  return (
    <>
      <div className="from-brand-700 to-brand-900 rounded-[18px] bg-gradient-to-br p-6 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={verdict.tone}>{verdict.label}</Badge>
              <span className="text-xs text-[#9aa7c7]">{report.adName}</span>
            </div>
            <h2 className="mt-2 text-xl font-bold">{advice.headline}</h2>
            <p className="mt-1 max-w-3xl text-[#c3cce2]">{advice.summary}</p>
          </div>
          <div className="text-center">
            <div className="text-gold-500 text-4xl font-bold">{advice.score}</div>
            <div className="text-[11px] text-[#9aa7c7]">Ad health / 100</div>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {stats.map(([k, v]) => (
            <div key={k} className="rounded-xl bg-white/10 px-3 py-2.5">
              <dt className="text-[11px] text-[#9aa7c7]">{k}</dt>
              <dd className="text-base font-bold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[11px] text-[#9aa7c7]">
          Checked {timeAgo(report.createdAt)} · next check after {formatDateTime(report.nextRunAt)}
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="What to do" description="In this order" />
          <CardContent className="space-y-3 pt-0">
            {(advice.actions ?? []).map((a, i) => (
              <div key={a.title} className="flex gap-3 rounded-[14px] border border-slate-200 p-4">
                <span className="bg-gold-500 text-brand-900 flex size-7 shrink-0 items-center justify-center rounded-full font-bold">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{a.title}</h3>
                    <Badge tone="indigo">{a.area.replace('_', ' ').toLowerCase()}</Badge>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-600">
                    {a.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs font-medium text-[#16a34a]">{a.expectedEffect}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Problems found" />
            <CardContent className="space-y-3 pt-0">
              {(advice.problems ?? []).length === 0 && <p className="text-slate-500">Nothing significant.</p>}
              {(advice.problems ?? []).map((p) => (
                <div key={p.title} className="flex gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[#d97706]" />
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {p.title} <Badge tone={IMPACT[p.impact]}>{p.impact.toLowerCase()}</Badge>
                    </p>
                    <p className="text-slate-500">{p.evidence}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
          <BulletCard title="What is working" icon={CheckCircle2} items={advice.whatsWorking ?? []} />
          <BulletCard title="Watch next" icon={Eye} items={advice.watchNext ?? []} />
        </div>
      </div>

      {(advice.creativeIdeas ?? []).length > 0 && (
        <Card>
          <CardHeader title="Ad copy to test" description="Check every claim before publishing" />
          <CardContent className="grid gap-3 pt-0 md:grid-cols-2 xl:grid-cols-3">
            {(advice.creativeIdeas ?? []).map((c) => (
              <div key={c.headline} className="rounded-[14px] bg-slate-50 p-4">
                <p className="flex gap-2 font-semibold">
                  <Lightbulb className="text-gold-600 size-4 shrink-0" /> {c.headline}
                </p>
                <p className="mt-1 whitespace-pre-line text-slate-600">{c.primaryText}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </>
  );
}

function BulletCard({ title, icon: Icon, items }: { title: string; icon: typeof Eye; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <Card>
      <CardHeader title={title} />
      <CardContent className="space-y-2 pt-0">
        {items.map((item) => (
          <p key={item} className="flex gap-2 text-slate-600">
            <Icon className="mt-0.5 size-4 shrink-0 text-[#16a34a]" /> <span>{item}</span>
          </p>
        ))}
      </CardContent>
    </Card>
  );
}

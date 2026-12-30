'use client';

import { BarChart3 } from 'lucide-react';
import { useState } from 'react';
import { Audiences, Controls, Summary } from '@/components/reports/actions';
import { Breakdowns, Trends, VideoReport } from '@/components/reports/analysis';
import { Compare } from '@/components/reports/compare';
import { AdSelect, Loading, useOverview } from '@/components/reports/shared';
import { Select } from '@/components/ui/form-controls';
import { FeatureUnavailable } from '@/components/layout/feature-unavailable';
import { SegmentedTabs, Skeleton } from '@/components/ui/misc';
import { errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { isForbidden, isIntegrationUnavailable } from '@/lib/integration-errors';
import { can } from '@/lib/permissions';

type Tab = 'trends' | 'breakdowns' | 'video' | 'compare' | 'summary' | 'controls' | 'audiences';

export default function AdReportsPage() {
  const { role } = useUser();
  const [tab, setTab] = useState<Tab>('trends');
  const [days, setDays] = useState(30);
  const [adId, setAdId] = useState('');
  const { data, error, isLoading, isError } = useOverview(days);

  if (!can.viewMetaAds(role)) {
    return (
      <FeatureUnavailable
        code="403"
        icon={BarChart3}
        title="Ad Reports not available"
        description="Only admins and team leads can view ad reports. Ask your admin for access."
      />
    );
  }

  if (isLoading && !data) {
    return <Skeleton className="h-[min(60vh,520px)] rounded-[18px]" />;
  }

  if (isError && !data) {
    if (isForbidden(error)) {
      return (
        <FeatureUnavailable
          code="403"
          icon={BarChart3}
          title="Ad Reports not available"
          description="Your account doesn’t have permission to view this page."
        />
      );
    }
    return (
      <FeatureUnavailable
        code={isIntegrationUnavailable(error) ? '503' : '503'}
        icon={BarChart3}
        title="Ad Reports unavailable"
        description={
          errorMessage(error) +
          ' Connect Meta in Settings, or use a deployment with META_* credentials configured.'
        }
      />
    );
  }

  const superAdmin = role === 'SUPER_ADMIN';
  const items: { value: Tab; label: string }[] = [
    { value: 'trends', label: 'Daily trends' },
    { value: 'breakdowns', label: 'Breakdowns' },
    { value: 'video', label: 'Video' },
    { value: 'compare', label: 'Compare' },
    ...(role === 'TEAM_LEAD' ? [] : [{ value: 'summary' as const, label: 'Daily summary' }]),
    ...(superAdmin
      ? [
          { value: 'controls' as const, label: 'Controls' },
          { value: 'audiences' as const, label: 'Audiences' },
        ]
      : []),
  ];
  const filtered = tab === 'trends' || tab === 'breakdowns';

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SegmentedTabs value={tab} onChange={(v) => setTab(v as Tab)} items={items} className="self-start" />
      {(filtered || tab === 'video' || tab === 'compare') && (
        <div className="flex flex-wrap gap-3">
          <div className="w-[170px]">
            <Select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[7, 30, 90, 180].map((d) => (
                <option key={d} value={d}>
                  Last {d} days
                </option>
              ))}
            </Select>
          </div>
          {filtered && (
            <div className="min-w-0 flex-1 sm:max-w-[520px]">
              <AdSelect
                label="Ad"
                all="All ads together"
                ads={data?.ads ?? []}
                value={adId}
                onChange={setAdId}
              />
            </div>
          )}
        </div>
      )}

      {tab === 'trends' && <Trends days={days} adId={adId} />}
      {tab === 'breakdowns' && <Breakdowns days={days} adId={adId} />}
      {tab === 'video' && <VideoReport days={days} />}
      {tab === 'summary' && <Summary canSend={superAdmin} />}
      {tab === 'audiences' && <Audiences />}
      {(tab === 'compare' || tab === 'controls') &&
        (!data ? (
          <Loading error={error} />
        ) : tab === 'compare' ? (
          <Compare ads={data.ads} currency={data.currency} />
        ) : (
          <Controls ads={data.ads} currency={data.currency} />
        ))}
    </div>
  );
}

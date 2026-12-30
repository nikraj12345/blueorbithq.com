'use client';

import { useState } from 'react';
import { useAdSetup, type AdSetup } from '@/components/meta/ad-setup';
import { cn } from '@/lib/utils';
import { AdSelect, Loading, money, num, Panel, type ReportAd } from './shared';

type Line = [group: string, label: string, a: string, b: string];

const setupLines = (s: AdSetup): [string, string, string][] => [
  ...s.campaign.map((r) => ['Campaign', r.label, r.value] as [string, string, string]),
  ...s.adSet.map((r) => ['Ad set', r.label, r.value] as [string, string, string]),
  ...s.audience.map((r) => ['Audience', r.label, r.value] as [string, string, string]),
  ['Audience', 'Interests', s.interestGroups.map((g) => g.join(', ')).join(' AND ') || 'None'],
  ...s.placements.map((r) => ['Placements', r.label, r.value] as [string, string, string]),
  ['Creative', 'Format', s.creative.format ?? '—'],
  ['Creative', 'Headline', s.creative.headlines.join('\n') || '—'],
  ['Creative', 'Primary text', s.creative.texts.join('\n') || '—'],
  ['Creative', 'Button', s.creative.buttons.join(', ') || '—'],
  ['Form', 'Instant form', s.forms.find((f) => f.current)?.name ?? '—'],
  ['Form', 'Phone OTP', s.forms.find((f) => f.current)?.otp ?? '—'],
  [
    'Form',
    'Questions',
    s.forms
      .find((f) => f.current)
      ?.questions.map((q) => q.label)
      .join('\n') ?? '—',
  ],
];

const resultLines = (x: ReportAd, y: ReportAd, currency: string): Line[] => {
  const line = (label: string, f: (a: ReportAd) => string): Line => ['Results', label, f(x), f(y)];
  return [
    line('Spend', (a) => money(a.spend, currency)),
    line('Leads', (a) => num(a.leads)),
    line('Cost per lead', (a) => money(a.costPerLead, currency)),
    line('Impressions', (a) => num(a.impressions)),
    line('Click rate', (a) => (a.ctr === null ? '—' : `${a.ctr}%`)),
  ];
};

function Table({ a, b, currency }: { a: ReportAd; b: ReportAd; currency: string }) {
  const first = useAdSetup(a.id);
  const second = useAdSetup(b.id);
  const [onlyDiff, setOnlyDiff] = useState(true);
  if (!first.data || !second.data) return <Loading error={first.error ?? second.error} />;

  const other = new Map(setupLines(second.data).map(([g, l, v]) => [`${g}|${l}`, v]));
  const mine = setupLines(first.data);
  const keys = new Set(mine.map(([g, l]) => `${g}|${l}`));
  const setup: Line[] = [
    ...mine.map(([g, l, v]): Line => [g, l, v, other.get(`${g}|${l}`) ?? '—']),
    ...setupLines(second.data)
      .filter(([g, l]) => !keys.has(`${g}|${l}`))
      .map(([g, l, v]): Line => [g, l, '—', v]),
  ];
  const lines = [...resultLines(a, b, currency), ...setup.filter((l) => !onlyDiff || l[2] !== l[3])];

  return (
    <Panel title="Side by side" hint="Highlighted settings differ between the two ads">
      <label className="mb-3 flex items-center gap-2 text-[12.5px] text-[#0F172A]">
        <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
        Show only settings that differ
      </label>
      {setup.every((l) => l[2] === l[3]) && (
        <p className="mb-3 rounded-[10px] bg-[#F5F6FA] px-3 py-2 text-[12.5px] text-[#0F172A]">
          Both ads have the same settings. Only their results differ.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] table-fixed text-[12.5px]">
          <thead>
            <tr className="text-left text-[#0F172A]">
              <th className="w-[130px] py-2" />
              <th className="px-3 py-2">{a.name}</th>
              <th className="px-3 py-2">{b.name}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([group, label, x, y], i) => (
              <tr key={`${group}|${label}`} className="border-t border-[#F1F3F9] align-top">
                <th className="py-2 pr-2 text-left font-normal text-[#64748B]">
                  {lines[i - 1]?.[0] !== group && (
                    <span className="block text-[10px] font-bold tracking-wide text-[#A8761B] uppercase">
                      {group}
                    </span>
                  )}
                  {label}
                </th>
                {[x, y].map((v, side) => (
                  <td
                    key={side}
                    className={cn(
                      'px-3 py-2 break-words whitespace-pre-line text-[#0F172A]',
                      group !== 'Results' && x !== y && 'bg-[#FDF6E3]',
                    )}
                  >
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function Compare({ ads, currency }: { ads: ReportAd[]; currency: string }) {
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const a = ads.find((x) => x.id === first);
  const b = ads.find((x) => x.id === second);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <AdSelect label="Choose the first ad" ads={ads} value={first} onChange={setFirst} />
        <AdSelect label="Choose the second ad" ads={ads} value={second} onChange={setSecond} />
      </div>
      {a && b && a.id !== b.id ? (
        <Table a={a} b={b} currency={currency} />
      ) : (
        <p className="text-[13px] text-[#64748B]">Pick two different ads to compare.</p>
      )}
    </div>
  );
}

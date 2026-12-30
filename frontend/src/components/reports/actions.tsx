'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/form-controls';
import { api, errorMessage } from '@/lib/api';
import { Loading, money, Panel, pretty, useReport, type ReportAd } from './shared';

interface ManageState {
  permission: boolean;
  managementEnabled: boolean;
  audiencesEnabled: boolean;
  maxDailyBudget: number;
  minLookalikeSource: number;
  audiences: { kind: 'all' | 'won'; label: string; contacts: number }[];
}

const BASE = '/integrations/meta/reports';

function useSend() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown; done?: string }) =>
      api<unknown>(`${BASE}/${path}`, { method: 'POST', body }),
    onSuccess: (_, v) => {
      if (v.done) toast.success(v.done);
      void qc.invalidateQueries({ queryKey: ['meta'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

function Setup({ enabled, permission, flag }: { enabled: boolean; permission: boolean; flag: string }) {
  if (enabled && permission) return null;
  return (
    <div className="rounded-[14px] border border-[#F0DCA8] bg-[#FDF8EC] p-4 text-[12.5px] text-[#8A6114]">
      <p className="font-semibold">Not active yet</p>
      <ul className="mt-1 list-disc pl-5">
        {!permission && (
          <li>
            The Meta token needs the <b>ads_management</b> permission.
          </li>
        )}
        {!enabled && (
          <li>
            Set <b>{flag}=yes</b> in <code>backend/.env</code> and restart the API.
          </li>
        )}
      </ul>
      <p className="mt-1">Steps are in docs/AD_REPORTS.md.</p>
    </div>
  );
}

interface Item {
  type: 'campaign' | 'adset' | 'ad';
  id: string;
  name: string;
  status: string;
  budget: number | null;
}

/** Every campaign, ad set and ad once, parents first. */
function items(ads: ReportAd[]): Item[] {
  const out = new Map<string, Item>();
  for (const a of ads) {
    for (const type of ['campaign', 'adset'] as const) {
      const p = a[type];
      if (p) out.set(p.id, { type, id: p.id, name: p.name, status: p.status ?? '', budget: p.dailyBudget });
    }
    out.set(a.id, { type: 'ad', id: a.id, name: a.name, status: a.status, budget: null });
  }
  const order = { campaign: 0, adset: 1, ad: 2 };
  return [...out.values()].sort((x, y) => order[x.type] - order[y.type]);
}

const TYPE = { campaign: 'Campaign', adset: 'Ad set', ad: 'Ad' };

export function Controls({ ads, currency }: { ads: ReportAd[]; currency: string }) {
  const { data: state, error } = useReport<ManageState>('manage');
  const send = useSend();
  const [confirm, setConfirm] = useState<{ item: Item; budget?: boolean } | null>(null);
  const [amount, setAmount] = useState('');
  if (!state) return <Loading error={error} />;
  const ready = state.permission && state.managementEnabled;
  const item = confirm?.item;
  const turnOn = item?.status !== 'ACTIVE';
  const value = Number(amount);

  const apply = () => {
    if (!item) return;
    send.mutate(
      confirm.budget
        ? {
            path: 'manage/budget',
            body: { type: item.type, id: item.id, dailyBudget: value },
            done: 'Budget updated in Meta',
          }
        : {
            path: 'manage/status',
            body: { type: item.type, id: item.id, status: turnOn ? 'ACTIVE' : 'PAUSED' },
            done: turnOn ? 'Resumed in Meta' : 'Paused in Meta',
          },
      { onSuccess: () => setConfirm(null) },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Setup enabled={state.managementEnabled} permission={state.permission} flag="META_MANAGEMENT_ENABLED" />
      <Panel
        title="Pause, resume and budgets"
        hint="Changes apply to your real ad account. An ad runs only if its campaign and ad set are also on."
      >
        <ul className="divide-y divide-[#F1F3F9]">
          {items(ads).map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <span className="w-16 text-[11px] font-semibold text-[#64748B] uppercase">{TYPE[i.type]}</span>
              <span className="min-w-[200px] flex-1 text-[13px] font-medium break-words text-[#0F172A]">
                {i.name}
              </span>
              <Badge tone={i.status === 'ACTIVE' ? 'green' : 'gray'}>{pretty(i.status)}</Badge>
              {i.budget !== null && (
                <span className="text-[12px] text-[#64748B]">{money(i.budget, currency)}/day</span>
              )}
              {i.budget !== null && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!ready}
                  onClick={() => {
                    setAmount(String(i.budget));
                    setConfirm({ item: i, budget: true });
                  }}
                >
                  Budget
                </Button>
              )}
              <Button size="sm" variant="secondary" disabled={!ready} onClick={() => setConfirm({ item: i })}>
                {i.status === 'ACTIVE' ? 'Pause' : 'Resume'}
              </Button>
            </li>
          ))}
        </ul>
      </Panel>

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        {confirm && item && (
          <DialogContent
            title={confirm.budget ? 'Change daily budget' : turnOn ? 'Resume in Meta?' : 'Pause in Meta?'}
            size="sm"
          >
            <div className="space-y-3 px-6 py-4 text-[13px] text-[#0F172A]">
              <p>
                {TYPE[item.type]}: <b>{item.name}</b>
              </p>
              {confirm.budget ? (
                <>
                  <Input
                    type="number"
                    min={100}
                    max={state.maxDailyBudget}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    aria-label="Daily budget"
                  />
                  <p className="text-[#64748B]">
                    Now {money(item.budget, currency)} a day. Meta may spend somewhat more on some days. Limit
                    here: {money(state.maxDailyBudget, currency)}.
                  </p>
                </>
              ) : (
                <p className="text-[#64748B]">
                  {turnOn
                    ? 'It can start spending money straight away.'
                    : 'It will stop showing until resumed.'}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button
                onClick={apply}
                loading={send.isPending}
                disabled={
                  confirm.budget && !(value >= 100 && value <= state.maxDailyBudget && value !== item.budget)
                }
              >
                {confirm.budget
                  ? `Set ${money(value, currency)} a day`
                  : turnOn
                    ? 'Yes, resume'
                    : 'Yes, pause'}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

export function Audiences() {
  const { data: state, error } = useReport<ManageState>('manage');
  const send = useSend();
  const [consent, setConsent] = useState(false);
  const [percent, setPercent] = useState('1');
  if (!state) return <Loading error={error} />;
  const ready = state.permission && state.audiencesEnabled && consent;
  return (
    <div className="flex flex-col gap-4">
      <Setup enabled={state.audiencesEnabled} permission={state.permission} flag="META_AUDIENCES_ENABLED" />
      <label className="flex items-start gap-2.5 rounded-[14px] border border-[#E7EAF3] bg-white p-4 text-[12.5px] text-[#0F172A]">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        These people agreed that we may use their phone and email for advertising. Details are scrambled
        (hashed) before they are sent to Meta.
      </label>
      {state.audiences.map((a) => (
        <Panel key={a.kind} title={a.label} hint={`${a.contacts} contacts in the CRM`}>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              disabled={!ready || !a.contacts}
              loading={send.isPending}
              onClick={() => {
                if (window.confirm(`Send ${a.contacts} hashed contacts to Meta?`)) {
                  send.mutate({
                    path: 'audiences/sync',
                    body: { kind: a.kind, consentConfirmed: true },
                    done: 'Audience updated in Meta',
                  });
                }
              }}
            >
              Create / update audience
            </Button>
            <div className="w-[170px]">
              <Select
                aria-label="Lookalike size"
                value={percent}
                onChange={(e) => setPercent(e.target.value)}
                className="h-9"
              >
                {[1, 2, 3, 5, 10].map((p) => (
                  <option key={p} value={p}>
                    {p}% most similar
                  </option>
                ))}
              </Select>
            </div>
            <Button
              variant="secondary"
              disabled={!ready || a.contacts < state.minLookalikeSource}
              onClick={() => {
                if (window.confirm(`Create a ${percent}% lookalike in Meta?`)) {
                  send.mutate({
                    path: 'audiences/lookalike',
                    body: { kind: a.kind, percent: Number(percent), consentConfirmed: true },
                    done: 'Lookalike requested',
                  });
                }
              }}
            >
              Create lookalike
            </Button>
          </div>
          {a.contacts < state.minLookalikeSource && (
            <p className="mt-2 text-[12px] text-[#64748B]">
              A lookalike needs at least {state.minLookalikeSource} contacts.
            </p>
          )}
        </Panel>
      ))}
      <p className="text-[12px] text-[#64748B]">
        To stop paying for people who already enquired, add &quot;CRM · All enquiries&quot; under Exclude in
        your ad set in Ads Manager.
      </p>
    </div>
  );
}

export function Summary({ canSend }: { canSend: boolean }) {
  const { data, error } = useReport<{ date: string; lines: [string, string][] }>('summary');
  const send = useSend();
  const [results, setResults] = useState<string[]>([]);
  if (!data) return <Loading error={error} />;
  return (
    <Panel title={`Summary for ${data.date}`} hint="This is what the morning message contains">
      <dl className="max-w-md divide-y divide-[#F1F3F9]">
        {data.lines.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2 text-[13px]">
            <dt className="text-[#64748B]">{k}</dt>
            <dd className="font-semibold text-[#0F172A]">{v}</dd>
          </div>
        ))}
      </dl>
      {canSend && (
        <div className="mt-3">
          <Button
            variant="secondary"
            loading={send.isPending}
            onClick={() =>
              send.mutate(
                { path: 'summary/send' },
                { onSuccess: (r) => setResults((r as { results: string[] }).results) },
              )
            }
          >
            Send it now
          </Button>
          {results.map((r) => (
            <p key={r} className="mt-2 text-[12.5px] text-[#0F172A]">
              {r}
            </p>
          ))}
        </div>
      )}
    </Panel>
  );
}

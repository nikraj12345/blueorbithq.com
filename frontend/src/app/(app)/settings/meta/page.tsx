'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  FlaskConical,
  History,
  Megaphone,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { EmptyState, PageHeader, Pagination, Skeleton } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import type { Tone } from '@/lib/constants';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useUser } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { qk, useMetaEvents, useMetaStatus } from '@/lib/queries';
import type { MetaEventStatus } from '@/lib/types';

const EVENT_TONE: Record<MetaEventStatus, Tone> = {
  PENDING: 'amber',
  PROCESSING: 'sky',
  PROCESSED: 'green',
  DUPLICATE: 'gray',
  FAILED: 'red',
};

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      {ok ? (
        <CheckCircle2 className="size-4 text-emerald-600" />
      ) : (
        <XCircle className="size-4 text-red-500" />
      )}
      <span className={ok ? 'text-slate-700' : 'text-slate-500'}>{label}</span>
    </li>
  );
}

export default function MetaSettingsPage() {
  const user = useUser();
  const qc = useQueryClient();
  const status = useMetaStatus();
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const events = useMetaEvents({ status: filter || undefined, page, pageSize: 20 });
  const [simOpen, setSimOpen] = useState(false);
  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/v1/webhooks/meta`
      : '/api/v1/webhooks/meta';

  const refresh = () => qc.invalidateQueries({ queryKey: qk.meta });

  const reconcile = useMutation({
    mutationFn: (days?: number) =>
      api<{ checked: number; recovered: number }>('/integrations/meta/reconcile', {
        method: 'POST',
        body: days ? { days } : {},
      }),
    onSuccess: (r) => {
      refresh();
      qc.invalidateQueries({ queryKey: qk.leads });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      toast.success(
        r.recovered > 0
          ? `Imported ${r.recovered} new lead(s) from Meta (${r.checked} checked)`
          : `All ${r.checked} lead(s) on Meta are already in the CRM`,
      );
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const retry = useMutation({
    mutationFn: (id: string) => api(`/integrations/meta/events/${id}/retry`, { method: 'POST' }),
    onSuccess: () => {
      refresh();
      qc.invalidateQueries({ queryKey: qk.leads });
      toast.success('Retried');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const whatsappBulk = useMutation({
    mutationFn: () =>
      api<{
        leadCount: number;
        recipientCount: number;
        messagesSent: number;
        failures: string[];
      }>('/notifications/whatsapp/latest-leads', { method: 'POST', body: { limit: 10 } }),
    onSuccess: (r) => {
      if (r.failures.length) {
        toast.warning(
          `Sent ${r.messagesSent} of ${r.leadCount} lead alert(s) to ${r.recipientCount} number(s). Some failed — see server logs.`,
        );
      } else {
        toast.success(
          `Sent ${r.messagesSent} lead alert(s) (${r.leadCount} leads × template) to ${r.recipientCount} WhatsApp number(s)`,
        );
      }
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const s = status.data;
  const showWhatsAppBulk = can.sendWhatsAppLeadBulk(user.role);

  return (
    <>
      <PageHeader
        title="Meta Lead Ads"
        description="Leads from Facebook & Instagram Instant Forms arrive here in real time and are assigned round-robin."
        actions={
          <>
            {s?.simulationAllowed && (
              <Button variant="secondary" onClick={() => setSimOpen(true)}>
                <FlaskConical /> Send test lead
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                if (
                  window.confirm(
                    'Import every lead from your active Meta forms in the last 90 days? Leads already in the CRM are skipped.',
                  )
                )
                  reconcile.mutate(90);
              }}
              loading={reconcile.isPending && reconcile.variables === 90}
              disabled={!s?.configured || reconcile.isPending}
              title="One-time import of past leads (Meta keeps leads for 90 days)"
            >
              <History /> Import last 90 days
            </Button>
            <Button
              variant="secondary"
              onClick={() => reconcile.mutate(undefined)}
              loading={reconcile.isPending && reconcile.variables === undefined}
              disabled={!s?.configured || reconcile.isPending}
              title="Fetch leads from the last 48 hours that webhooks may have missed"
            >
              <RefreshCw /> Sync now
            </Button>
          </>
        }
      />

      {status.isLoading || !s ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card>
            <CardHeader title="Connection" />
            <CardContent className="space-y-4">
              <ul className="space-y-2">
                <Check ok={s.configured} label="App secret & page access token set" />
                <Check ok={s.webhookVerifyTokenSet} label="Webhook verify token set" />
                <Check
                  ok={s.pageIds.length > 0}
                  label={`Pages: ${s.pageIds.length ? s.pageIds.join(', ') : 'none'}`}
                />
                <Check ok={s.reconciliationEnabled} label="Auto-sync from Meta forms (every few minutes)" />
              </ul>
              <div className="text-xs text-slate-500">
                Graph API {s.graphVersion} · Last lead {s.lastEventAt ? timeAgo(s.lastEventAt) : 'never'}
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-slate-600">Webhook callback URL</p>
                <div className="flex gap-2">
                  <Input readOnly value={webhookUrl} className="font-mono text-xs" />
                  <Button
                    variant="secondary"
                    size="icon"
                    aria-label="Copy URL"
                    onClick={() =>
                      navigator.clipboard.writeText(webhookUrl).then(() => toast.success('Copied'))
                    }
                  >
                    <Copy />
                  </Button>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Subscribe the Page to the “leadgen” field in your Meta app.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Events" description="All webhook events by outcome" />
            <CardContent className="grid grid-cols-2 gap-3">
              {(['PROCESSED', 'DUPLICATE', 'PENDING', 'FAILED'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setFilter(k);
                    setPage(1);
                  }}
                  className="rounded-lg bg-slate-50 px-3 py-3 text-left hover:bg-slate-100"
                >
                  <p className="text-2xl font-semibold text-slate-900">{s.counts[k] ?? 0}</p>
                  <Badge tone={EVENT_TONE[k]}>{k.toLowerCase()}</Badge>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Round-robin rotation"
              description="Next lead goes to whoever waited longest"
              action={
                <Link href="/team" className="text-brand-700 text-sm font-medium hover:underline">
                  Manage
                </Link>
              }
            />
            {s.rotation.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-red-600">
                Nobody is in the rotation. New leads will stay unassigned until you include team members.
              </p>
            ) : (
              <ol className="divide-y divide-slate-100">
                {s.rotation.map((u, i) => (
                  <li key={u.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <span className="w-5 text-xs font-semibold text-slate-400">{i + 1}</span>
                    <span className="flex-1 font-medium text-slate-800">{u.name}</span>
                    {i === 0 && <Badge tone="gold">Next</Badge>}
                    <span className="text-xs text-slate-500">
                      {u.lastLeadAssignedAt ? timeAgo(u.lastLeadAssignedAt) : 'no leads yet'}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      )}

      {showWhatsAppBulk && (
        <Card className="mt-5">
          <CardHeader
            title="WhatsApp lead alerts (test)"
            description="Sends the 10 most recent leads using your approved new-lead template. Messages go only to NOTIFY_WHATSAPP_TO in backend/.env — not sales reps."
          />
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              loading={whatsappBulk.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    'Send one WhatsApp template message per lead (latest 10) to every number in NOTIFY_WHATSAPP_TO?',
                  )
                )
                  whatsappBulk.mutate();
              }}
            >
              <MessageCircle /> Send latest 10 leads on WhatsApp
            </Button>
            <p className="text-xs text-slate-500">
              Requires NOTIFY_WHATSAPP_ENABLED=yes and an approved template (e.g. new_lead_alert).
            </p>
          </CardContent>
        </Card>
      )}

      <Card className="mt-5">
        <CardHeader
          title="Incoming events"
          description="Every webhook is stored first, then processed. Failed events retry automatically."
          action={
            <Select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="">All statuses</option>
              {Object.keys(EVENT_TONE).map((k) => (
                <option key={k} value={k}>
                  {k.charAt(0) + k.slice(1).toLowerCase()}
                </option>
              ))}
            </Select>
          }
        />
        {events.isLoading ? (
          <div className="p-4">
            <Skeleton className="h-40" />
          </div>
        ) : !events.data?.items.length ? (
          <EmptyState
            icon={Megaphone}
            title="No events yet"
            description="Leads from your Meta ads will be listed here."
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>Received</TH>
                  <TH>Lead ID</TH>
                  <TH>Origin</TH>
                  <TH>Status</TH>
                  <TH>CRM lead</TH>
                  <TH className="text-right" />
                </TR>
              </THead>
              <TBody>
                {events.data.items.map((e) => (
                  <TR key={e.id}>
                    <TD
                      className="text-xs whitespace-nowrap text-slate-600"
                      title={formatDateTime(e.receivedAt)}
                    >
                      {timeAgo(e.receivedAt)}
                    </TD>
                    <TD className="font-mono text-xs">{e.leadgenId}</TD>
                    <TD className="text-xs text-slate-600">{e.origin.toLowerCase()}</TD>
                    <TD>
                      <Badge tone={EVENT_TONE[e.status]}>{e.status.toLowerCase()}</Badge>
                      {e.attempts > 1 && (
                        <span className="ml-2 text-xs text-slate-400">{e.attempts} attempts</span>
                      )}
                      {e.lastError && (
                        <p className="mt-1 max-w-sm truncate text-xs text-red-600" title={e.lastError}>
                          {e.lastError}
                        </p>
                      )}
                    </TD>
                    <TD>
                      {e.lead ? (
                        <Link href={`/leads/${e.lead.id}`} className="text-brand-700 hover:underline">
                          {e.lead.name}
                          <span className="block text-xs text-slate-500">
                            {e.lead.owner?.name ?? 'Unassigned'}
                          </span>
                        </Link>
                      ) : (
                        '—'
                      )}
                    </TD>
                    <TD className="text-right">
                      {e.status === 'FAILED' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => retry.mutate(e.id)}
                          loading={retry.isPending && retry.variables === e.id}
                        >
                          <RotateCcw /> Retry
                        </Button>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={events.data.page}
              totalPages={events.data.totalPages}
              total={events.data.total}
              pageSize={events.data.pageSize}
              onPage={setPage}
            />
          </>
        )}
      </Card>

      <SimulateDialog open={simOpen} onOpenChange={setSimOpen} onDone={refresh} />
    </>
  );
}

function randomTestPhone() {
  return '98' + String(10_000_000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90_000_000));
}

function SimulateDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [v, setV] = useState(() => ({
    fullName: 'Test Lead',
    phone: randomTestPhone(),
    email: '',
    city: 'Noida',
    platform: 'fb' as 'fb' | 'ig',
    campaignName: 'Sector 150 Launch',
    adName: 'Staffing — Volume hiring',
    formName: 'Site Visit Form',
    budget: '75L - 1Cr',
    configuration: '25 warehouse openings',
  }));
  const set = (k: keyof typeof v, val: string) => setV((p) => ({ ...p, [k]: val }));
  const mutation = useMutation({
    mutationFn: () =>
      api<{ leadId: string; duplicate: boolean }>('/integrations/meta/simulate', {
        method: 'POST',
        body: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '')),
      }),
    onSuccess: (r) => {
      onDone();
      qc.invalidateQueries({ queryKey: qk.leads });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      toast.success(r.duplicate ? 'Duplicate phone: logged as re-enquiry' : 'Test lead created and assigned');
      onOpenChange(false);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="md"
        title="Send a test Meta lead"
        description="Runs a fake Instant Form submission through the real pipeline: mapping, de-duplication and round-robin. Disabled in production."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <Field label="Full name" required>
            <Input value={v.fullName} onChange={(e) => set('fullName', e.target.value)} />
          </Field>
          <Field label="Phone" required>
            <Input value={v.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label="Email">
            <Input value={v.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label="Platform">
            <Select value={v.platform} onChange={(e) => set('platform', e.target.value)}>
              <option value="fb">Facebook</option>
              <option value="ig">Instagram</option>
            </Select>
          </Field>
          <Field label="Campaign">
            <Input value={v.campaignName} onChange={(e) => set('campaignName', e.target.value)} />
          </Field>
          <Field label="Ad">
            <Input value={v.adName} onChange={(e) => set('adName', e.target.value)} />
          </Field>
          <Field label="Budget answer">
            <Input value={v.budget} onChange={(e) => set('budget', e.target.value)} />
          </Field>
          <Field label="Configuration answer">
            <Input value={v.configuration} onChange={(e) => set('configuration', e.target.value)} />
          </Field>
          <DialogFooter className="sm:col-span-2">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Send test lead
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

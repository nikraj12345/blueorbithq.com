'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlarmClock,
  ArrowLeft,
  BadgeCheck,
  CalendarClock,
  Clock,
  Copy,
  Mail,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Trash2,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActivityComposer, quickFollowUps } from '@/components/leads/activity-composer';
import { ActivityTimeline } from '@/components/leads/activity-timeline';
import { AssignDialog } from '@/components/leads/assign-dialog';
import { LeadStatusBadge, TemperatureBadge } from '@/components/leads/lead-badges';
import { LeadFormDialog } from '@/components/leads/lead-form-dialog';
import { StatusStepper } from '@/components/leads/status-stepper';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/form-controls';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { LEAD_SOURCE, LEAD_STATUS, PIPELINE, PROPERTY_TYPE, REQUIREMENT, ROLE_LABEL } from '@/lib/constants';
import {
  formatDateTime,
  formatFollowUp,
  formatPhone,
  formatPrice,
  fromDateTimeLocal,
  humanize,
  initials,
  leadBudget,
  timeAgo,
  toDateTimeLocal,
  whatsappLink,
} from '@/lib/format';
import { can } from '@/lib/permissions';
import { qk, useLead } from '@/lib/queries';
import type { LeadDetail } from '@/lib/types';
import { cn } from '@/lib/utils';

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: lead, isLoading, error } = useLead(id);

  if (isLoading) return <DetailSkeleton />;
  if (!lead) {
    return (
      <div className="rounded-[18px] border border-[#E7EAF3] bg-white">
        <EmptyState
          icon={AlarmClock}
          title={
            error instanceof ApiError && error.status === 404 ? 'Lead not found' : 'Could not load this lead'
          }
          description="It may have been deleted, or it is not assigned to you or your team."
          action={
            <Link href="/leads" className={buttonVariants({ variant: 'secondary' })}>
              Back to leads
            </Link>
          }
        />
      </div>
    );
  }
  return <LeadView lead={lead} />;
}

function LeadView({ lead }: { lead: LeadDetail }) {
  const user = useUser();
  const router = useRouter();
  const qc = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [tlFilter, setTlFilter] = useState<'ALL' | 'CALL' | 'WHATSAPP' | 'NOTE'>('ALL');

  const convert = useMutation({
    mutationFn: () =>
      api<{ customerId: string; created: boolean }>(`/leads/${lead.id}/convert`, { method: 'POST' }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: qk.lead(lead.id) });
      qc.invalidateQueries({ queryKey: qk.customers });
      toast.success(res.created ? 'Customer profile created' : 'Linked to existing customer');
      router.push(`/customers/${res.customerId}`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: () => api(`/leads/${lead.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.leads });
      toast.success('Lead deleted');
      router.replace('/leads');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const hasMeta =
    lead.source.startsWith('META_') ||
    !!lead.metaLeadgenId ||
    !!lead.metaCampaignName ||
    !!lead.metaFormName ||
    (!!lead.metaAnswers && Object.keys(lead.metaAnswers).length > 0);

  const greeting = `Hi ${lead.name.split(' ')[0]}, this is ${user.name.split(' ')[0]} from Earthempire Realcon regarding your property enquiry.`;
  const enquiredAt = lead.consentAt ?? lead.createdAt;

  const filteredActivities = lead.activities.filter((a) => {
    if (tlFilter === 'ALL') return true;
    return a.type === tlFilter;
  });

  const currentStageIdx = PIPELINE.indexOf(lead.status);

  return (
    <div className="flex flex-col gap-4">
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/leads"
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#E7EAF3] bg-white px-3.5 text-[12.5px] font-semibold text-[#0F172A] transition-colors hover:border-slate-300 hover:bg-[#F8FAFC]"
        >
          <ArrowLeft className="size-4" /> Back to Leads Pipeline
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setEditOpen(true)}>
            <Pencil /> Edit
          </Button>
          {can.assignLeads(user.role) && (
            <Button variant="secondary" onClick={() => setAssignOpen(true)}>
              <UserCheck /> Assign
            </Button>
          )}
          {lead.customer ? (
            <Link
              href={`/customers/${lead.customer.id}`}
              className={buttonVariants({ variant: 'secondary' })}
            >
              <BadgeCheck className="text-emerald-600" /> Customer profile
            </Link>
          ) : (
            <Button variant="gold" onClick={() => convert.mutate()} loading={convert.isPending}>
              <BadgeCheck /> Convert to customer
            </Button>
          )}
          {can.deleteRecords(user.role) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="icon" aria-label="More actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  destructive
                  onSelect={() => {
                    if (window.confirm(`Delete lead “${lead.name}”? This cannot be undone from the app.`))
                      remove.mutate();
                  }}
                >
                  <Trash2 /> Delete lead
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <StatusStepper lead={lead} />

      {/* 3-Column Lead Detail Grid matching reference UI */}
      <div className="grid grid-cols-1 items-start gap-[18px] xl:grid-cols-[320px_1fr_340px]">
        {/* Left Column: Profile, Quick Actions, Contact, Requirement & Timing */}
        <div className="flex flex-col gap-4 rounded-[18px] border border-[#E7EAF3] bg-white p-6 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
          <div className="flex items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#FBF3DD] text-[16px] font-bold text-[#A8761B]">
              {initials(lead.name)}
            </div>
            <div className="min-w-0">
              <div className="truncate text-[17px] font-bold text-[#0F172A]">{lead.name}</div>
              <div className="text-[12px] text-[#64748B]">
                {LEAD_SOURCE[lead.source].short} · {LEAD_STATUS[lead.status].label}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <LeadStatusBadge status={lead.status} />
            <TemperatureBadge value={lead.temperature} />
            {leadBudget(lead) && <Badge tone="gold">{leadBudget(lead)}</Badge>}
            {lead.configuration && <Badge tone="indigo">{humanize(lead.configuration)}</Badge>}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a href={`tel:${lead.phone}`} className={buttonVariants({ variant: 'secondary' })}>
              <Phone className="size-3.5" /> Call
            </a>
            <a
              href={whatsappLink(lead.phone, greeting)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'secondary' })}
            >
              <MessageCircle className="size-3.5 text-[#16A34A]" /> WhatsApp
            </a>
            {lead.email ? (
              <a href={`mailto:${lead.email}`} className={buttonVariants({ variant: 'secondary' })}>
                <Mail className="size-3.5" /> Email
              </a>
            ) : (
              <Button variant="secondary" disabled>
                <Mail className="size-3.5" /> No Email
              </Button>
            )}
            <a href="#follow-up-card" className={buttonVariants({ variant: 'gold' })}>
              <CalendarClock className="size-3.5" /> Follow-up
            </a>
          </div>

          <div className="h-px bg-[#E7EAF3]" />

          {/* Contact & Requirement */}
          <div className="flex flex-col gap-2.5 text-[12.5px]">
            <DetailField label="PHONE" value={formatPhone(lead.phone)} />
            {lead.alternatePhone && (
              <DetailField label="ALTERNATE PHONE" value={formatPhone(lead.alternatePhone)} />
            )}
            <DetailField label="EMAIL" value={lead.email ?? '—'} />
            <DetailField
              label="REQUIREMENT"
              value={
                [
                  lead.requirement ? REQUIREMENT[lead.requirement] : null,
                  lead.propertyType ? PROPERTY_TYPE[lead.propertyType] : null,
                  humanize(lead.configuration),
                ]
                  .filter(Boolean)
                  .join(' · ') || '—'
              }
            />
            <DetailField
              label="PREFERRED LOCATION"
              value={[lead.location, lead.city].map(humanize).filter(Boolean).join(', ') || '—'}
            />
            <DetailField label="BUDGET" value={leadBudget(lead) ?? '—'} />
            {lead.interestedProperty && (
              <div>
                <span className="block text-[10.5px] font-semibold tracking-wider text-[#94A3B8] uppercase">
                  INTERESTED PROPERTY
                </span>
                <Link
                  href={`/properties/${lead.interestedProperty.id}`}
                  className="font-semibold text-[#1A2C63] hover:underline"
                >
                  {lead.interestedProperty.title} (
                  {formatPrice(lead.interestedProperty.price, lead.interestedProperty.listingType)})
                </Link>
              </div>
            )}
            <DetailField
              label="ASSIGNED TO"
              value={
                lead.owner
                  ? `${lead.owner.name} (${lead.owner.role ? ROLE_LABEL[lead.owner.role] : ''})`
                  : 'Unassigned'
              }
              danger={!lead.owner}
            />
          </div>

          <div className="h-px bg-[#E7EAF3]" />

          {/* Lead Timing Breakdown */}
          <div className="flex flex-col gap-2.5 text-[12.5px]">
            <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#0F172A] uppercase">
              <Clock className="size-3.5 text-[#E0B04A]" /> Lead Timing
            </div>
            <DetailField
              label="ENQUIRED / SUBMITTED"
              value={`${formatDateTime(enquiredAt)} (${timeAgo(enquiredAt)})`}
            />
            {lead.assignedAt && (
              <DetailField
                label="ASSIGNED AT"
                value={`${formatDateTime(lead.assignedAt)} (${timeAgo(lead.assignedAt)})`}
              />
            )}
            <DetailField
              label="FIRST CONTACTED"
              value={
                lead.firstContactedAt
                  ? `${formatDateTime(lead.firstContactedAt)} · ${responseTime(enquiredAt, lead.firstContactedAt)} response`
                  : 'Not contacted yet'
              }
              warning={!lead.firstContactedAt}
            />
            <DetailField
              label="LAST CONTACTED"
              value={
                lead.lastContactedAt
                  ? `${formatDateTime(lead.lastContactedAt)} (${timeAgo(lead.lastContactedAt)})`
                  : '—'
              }
            />
            <DetailField
              label="NEXT FOLLOW-UP"
              value={
                lead.nextFollowUpAt
                  ? `${formatFollowUp(lead.nextFollowUpAt)} (${formatDateTime(lead.nextFollowUpAt)})`
                  : 'Not scheduled'
              }
            />
          </div>
        </div>

        {/* Middle Column: Activity Composer + Timeline */}
        <div className="flex flex-col gap-4">
          <div className="rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
            <div className="mb-3">
              <div className="text-[16px] font-semibold text-[#0F172A]">Log activity</div>
              <div className="text-[12px] text-[#64748B]">
                Record calls, WhatsApp messages, notes & follow-ups
              </div>
            </div>
            <ActivityComposer lead={lead} />
          </div>

          <div className="rounded-[18px] border border-[#E7EAF3] bg-white p-6 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[16px] font-semibold text-[#0F172A]">Activity timeline</div>
                <div className="text-[12px] text-[#64748B]">{filteredActivities.length} entries</div>
              </div>
              <div className="inline-flex gap-0.5 rounded-[10px] bg-[#F5F6FA] p-[3px]">
                {(
                  [
                    { k: 'ALL', label: 'All' },
                    { k: 'CALL', label: 'Calls' },
                    { k: 'WHATSAPP', label: 'WhatsApp' },
                    { k: 'NOTE', label: 'Notes' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.k}
                    type="button"
                    onClick={() => setTlFilter(t.k)}
                    className={cn(
                      'rounded-[8px] px-3 py-1.5 text-[12px] font-medium transition-colors',
                      tlFilter === t.k
                        ? 'bg-white font-semibold text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                        : 'text-[#64748B] hover:text-[#0F172A]',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <ActivityTimeline activities={filteredActivities} />
          </div>
        </div>

        {/* Right Column: Navy Follow-up Action Card + Complete Meta Data + Deal Progress */}
        <div className="flex flex-col gap-4">
          <FollowUpNavyCard lead={lead} greeting={greeting} />

          {/* Complete Meta Lead Ads Data Card */}
          {hasMeta && <MetaLeadDataCard lead={lead} />}

          {/* Stage Progress Card */}
          <div className="flex flex-col gap-3 rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
            <div>
              <div className="text-[16px] font-semibold text-[#0F172A]">Deal progress</div>
              <div className="text-[12px] text-[#64748B]">
                {lead.status === 'LOST'
                  ? `Lost${lead.lostReason ? ` · ${lead.lostReason}` : ''}`
                  : `Stage ${Math.max(1, currentStageIdx + 1)} of ${PIPELINE.length}`}
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              {PIPELINE.map((st, idx) => {
                const state =
                  lead.status === 'LOST'
                    ? 'pending'
                    : idx < currentStageIdx || lead.status === 'WON'
                      ? 'done'
                      : idx === currentStageIdx
                        ? 'current'
                        : 'pending';
                return (
                  <div key={st} className="flex items-center gap-2.5 text-[13px]">
                    <div
                      className={cn(
                        'flex size-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                        state === 'done'
                          ? 'bg-[#16A34A] text-white'
                          : state === 'current'
                            ? 'bg-[#E0B04A] text-[#0A1128]'
                            : 'border border-[#E7EAF3] text-[#94A3B8]',
                      )}
                    >
                      {state === 'done' ? '✓' : state === 'current' ? '●' : ''}
                    </div>
                    <span
                      className={cn(
                        state === 'pending' ? 'font-medium text-[#94A3B8]' : 'font-semibold text-[#0F172A]',
                      )}
                    >
                      {LEAD_STATUS[st].label}
                    </span>
                    <span
                      className={cn(
                        'ml-auto text-[11.5px]',
                        state === 'current' ? 'font-semibold text-[#A8761B]' : 'text-[#94A3B8]',
                      )}
                    >
                      {state === 'done' ? 'Done' : state === 'current' ? 'In progress' : 'Pending'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <LeadFormDialog open={editOpen} onOpenChange={setEditOpen} lead={lead} />
      <AssignDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        leadIds={[lead.id]}
        currentOwnerId={lead.owner?.id}
      />
    </div>
  );
}

function DetailField({
  label,
  value,
  danger,
  warning,
}: {
  label: string;
  value: string;
  danger?: boolean;
  warning?: boolean;
}) {
  return (
    <div>
      <span className="block text-[10.5px] font-semibold tracking-wider text-[#94A3B8] uppercase">
        {label}
      </span>
      <strong
        className={cn(
          'break-words',
          danger ? 'text-[#DC2626]' : warning ? 'text-[#D97706]' : 'text-[#0F172A]',
        )}
      >
        {value}
      </strong>
    </div>
  );
}

function MetaLeadDataCard({ lead }: { lead: LeadDetail }) {
  const answers = lead.metaAnswers ? Object.entries(lead.metaAnswers) : [];

  const copyId = (val: string, label: string) => {
    void navigator.clipboard?.writeText(val);
    toast.success(`${label} copied`);
  };

  return (
    <div className="flex flex-col gap-3.5 rounded-[18px] border border-[#E7EAF3] bg-white p-5 shadow-[0_1px_2px_rgba(10,17,40,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-[#E8F0FE] text-[#2563EB]">
            <Megaphone className="size-4" />
          </div>
          <div>
            <div className="text-[15px] font-semibold text-[#0F172A]">Meta Lead Ads Data</div>
            <div className="text-[11.5px] text-[#64748B]">All fields received from Meta</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Badge tone="blue">{lead.metaPlatform === 'ig' ? 'Instagram' : 'Facebook'}</Badge>
          {lead.metaIsOrganic !== null && (
            <Badge tone={lead.metaIsOrganic ? 'green' : 'gold'}>
              {lead.metaIsOrganic ? 'Organic' : 'Paid Ad'}
            </Badge>
          )}
        </div>
      </div>

      {/* Attribution metadata */}
      <dl className="divide-y divide-[#F5F6FA] text-[12.5px]">
        {lead.metaCampaignName && (
          <MetaRow label="Campaign" value={lead.metaCampaignName} sub={lead.metaCampaignId} />
        )}
        {lead.metaAdsetName && <MetaRow label="Ad Set" value={lead.metaAdsetName} sub={lead.metaAdsetId} />}
        {lead.metaAdName && <MetaRow label="Ad" value={lead.metaAdName} sub={lead.metaAdId} />}
        {lead.metaFormName && (
          <MetaRow label="Instant Form" value={lead.metaFormName} sub={lead.metaFormId} />
        )}
        {lead.metaPageId && <MetaRow label="Page ID" value={lead.metaPageId} />}
        {lead.metaLeadgenId && (
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-[#64748B]">Leadgen ID</dt>
            <dd className="flex items-center gap-1.5 font-mono text-[11.5px] font-semibold text-[#0F172A]">
              <span className="max-w-[150px] truncate">{lead.metaLeadgenId}</span>
              <button
                type="button"
                onClick={() => copyId(lead.metaLeadgenId!, 'Leadgen ID')}
                className="rounded p-0.5 text-[#94A3B8] hover:bg-[#F5F6FA] hover:text-[#0F172A]"
                title="Copy Leadgen ID"
              >
                <Copy className="size-3" />
              </button>
            </dd>
          </div>
        )}
        {lead.consentAt && <MetaRow label="Submitted at" value={formatDateTime(lead.consentAt)} />}
      </dl>

      {/* All Instant Form Answers */}
      <div className="rounded-xl border border-[#E7EAF3] bg-[#F5F6FA] p-3.5">
        <div className="mb-2 text-[10.5px] font-bold tracking-wider text-[#1A2C63] uppercase">
          Instant Form Answers ({answers.length})
        </div>
        {answers.length === 0 ? (
          <p className="text-[12px] text-[#64748B]">No raw form answers attached.</p>
        ) : (
          <dl className="space-y-2 text-[12.5px]">
            {answers.map(([k, v]) => (
              <div key={k} className="rounded-lg bg-white px-3 py-2">
                <dt className="text-[10.5px] font-medium text-[#64748B] capitalize">
                  {k.replace(/_/g, ' ').replace(/\?$/, '')}
                </dt>
                <dd className="mt-0.5 font-semibold break-words text-[#0F172A]">{humanize(String(v))}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

function MetaRow({ label, value, sub }: { label: string; value: string; sub?: string | null }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt className="shrink-0 text-[#64748B]">{label}</dt>
      <dd className="min-w-0 text-right">
        <div className="font-semibold break-words text-[#0F172A]">{value}</div>
        {sub && <div className="font-mono text-[10.5px] text-[#94A3B8]">ID: {sub}</div>}
      </dd>
    </div>
  );
}

function FollowUpNavyCard({ lead, greeting }: { lead: LeadDetail; greeting: string }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const closed = lead.status === 'WON' || lead.status === 'LOST';

  const mutation = useMutation({
    mutationFn: (at: string | null) =>
      api<LeadDetail>(`/leads/${lead.id}/follow-up`, { method: 'POST', body: { at } }),
    onSuccess: (saved) => {
      qc.setQueryData(qk.lead(lead.id), saved);
      qc.invalidateQueries({ queryKey: qk.leads });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      toast.success(
        saved.nextFollowUpAt
          ? `Follow-up set for ${formatFollowUp(saved.nextFollowUpAt)}`
          : 'Follow-up cleared',
      );
      setEditing(false);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <div
      id="follow-up-card"
      className="flex flex-col gap-3 rounded-[18px] bg-gradient-to-br from-[#1A2C63] to-[#0A1128] p-[22px] text-white"
    >
      <div className="text-[10.5px] font-semibold tracking-[0.06em] text-[#E0B04A]">✦ NEXT FOLLOW-UP</div>
      <div className="text-[17px] font-bold">
        {closed
          ? 'Lead closed'
          : lead.nextFollowUpAt
            ? formatFollowUp(lead.nextFollowUpAt)
            : 'Schedule next follow-up'}
      </div>
      <div className="text-[12.5px] leading-[1.5] text-[#9AA7C7]">
        {closed
          ? `This lead is marked as ${LEAD_STATUS[lead.status].label}.`
          : lead.nextFollowUpAt
            ? `Scheduled for ${formatDateTime(lead.nextFollowUpAt)}.`
            : 'Set a reminder so this enquiry never slips through the cracks.'}
      </div>

      {!closed && !editing && (
        <div className="mt-1 flex gap-2">
          <a
            href={whatsappLink(lead.phone, greeting)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#E0B04A] px-3 text-[12.5px] font-semibold text-[#0A1128] hover:bg-[#C89732]"
          >
            💬 WhatsApp
          </a>
          <button
            type="button"
            onClick={() => {
              setValue(toDateTimeLocal(lead.nextFollowUpAt));
              setEditing(true);
            }}
            className="inline-flex h-9 items-center justify-center rounded-[10px] border border-[#1A2C63] bg-transparent px-3.5 text-[12.5px] font-semibold text-white hover:bg-white/10"
          >
            {lead.nextFollowUpAt ? 'Reschedule' : 'Schedule'}
          </button>
        </div>
      )}

      {editing && (
        <div className="mt-1 space-y-2.5 rounded-xl bg-white/10 p-3">
          <div className="flex flex-wrap gap-1.5">
            {quickFollowUps().map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => setValue(toDateTimeLocal(q.date))}
                className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
              >
                {q.label}
              </button>
            ))}
          </div>
          <Input
            type="datetime-local"
            value={value}
            min={toDateTimeLocal(new Date())}
            onChange={(e) => setValue(e.target.value)}
            className="bg-white text-slate-900"
          />
          <div className="flex justify-between gap-2">
            {lead.nextFollowUpAt ? (
              <button
                type="button"
                onClick={() => mutation.mutate(null)}
                disabled={mutation.isPending}
                className="text-xs font-medium text-red-300 hover:underline"
              >
                Clear
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-[#9AA7C7] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!value || mutation.isPending}
                onClick={() => mutation.mutate(fromDateTimeLocal(value))}
                className="rounded-lg bg-[#E0B04A] px-3 py-1.5 text-xs font-semibold text-[#0A1128] hover:bg-[#C89732] disabled:opacity-50"
              >
                {mutation.isPending ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function responseTime(from: string, to: string): string {
  const mins = Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000));
  if (mins < 60) return `${mins} min`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
}

function DetailSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-9 w-44 rounded-[10px]" />
      <Skeleton className="h-12 rounded-[14px]" />
      <div className="grid grid-cols-1 gap-[18px] xl:grid-cols-[320px_1fr_340px]">
        <Skeleton className="h-[520px] rounded-[18px]" />
        <Skeleton className="h-[520px] rounded-[18px]" />
        <Skeleton className="h-[520px] rounded-[18px]" />
      </div>
    </div>
  );
}

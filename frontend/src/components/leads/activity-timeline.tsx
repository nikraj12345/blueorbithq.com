import {
  ArrowRightLeft,
  BadgeCheck,
  CalendarClock,
  type LucideIcon,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Repeat,
  Sparkles,
  StickyNote,
  UserCheck,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { ACTIVITY_LABEL, CALL_OUTCOMES, LEAD_STATUS } from '@/lib/constants';
import { formatDateTime, formatFollowUp, timeAgo, readableNote } from '@/lib/format';
import type { LeadActivity, LeadActivityType, LeadStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const ICONS: Record<LeadActivityType, { icon: LucideIcon; cls: string }> = {
  CREATED: { icon: Sparkles, cls: 'bg-gold-100 text-gold-700' },
  NOTE: { icon: StickyNote, cls: 'bg-amber-50 text-amber-700' },
  CALL: { icon: Phone, cls: 'bg-teal-50 text-teal-700' },
  WHATSAPP: { icon: MessageCircle, cls: 'bg-emerald-50 text-emerald-700' },
  EMAIL: { icon: Mail, cls: 'bg-sky-50 text-sky-700' },
  MEETING: { icon: UsersRound, cls: 'bg-violet-50 text-violet-700' },
  STATUS_CHANGED: { icon: ArrowRightLeft, cls: 'bg-indigo-50 text-indigo-700' },
  ASSIGNED: { icon: UserCheck, cls: 'bg-brand-50 text-brand-700' },
  FOLLOW_UP_SET: { icon: CalendarClock, cls: 'bg-orange-50 text-orange-700' },
  RE_ENQUIRY: { icon: Repeat, cls: 'bg-pink-50 text-pink-700' },
  CONVERTED: { icon: BadgeCheck, cls: 'bg-emerald-50 text-emerald-700' },
  UPDATED: { icon: Pencil, cls: 'bg-slate-100 text-slate-600' },
};

function headline(a: LeadActivity): React.ReactNode {
  const m = (a.metadata ?? {}) as Record<string, unknown>;
  const who = a.actor?.name ?? 'System';
  switch (a.type) {
    case 'STATUS_CHANGED': {
      const to = m.to as LeadStatus | undefined;
      return (
        <>
          <b>{who}</b> {m.automatic ? 'auto-moved' : 'moved'} the lead to{' '}
          <span className="font-medium" style={{ color: to ? LEAD_STATUS[to]?.color : undefined }}>
            {to ? LEAD_STATUS[to]?.label : '—'}
          </span>
        </>
      );
    }
    case 'ASSIGNED':
      return (
        <>
          <b>{who}</b> assigned the lead to <b>{String(m.toName ?? '—')}</b>
        </>
      );
    case 'FOLLOW_UP_SET':
      return m.at ? (
        <>
          <b>{who}</b> scheduled a follow-up for <b>{formatFollowUp(m.at as string)}</b>
        </>
      ) : (
        <>
          <b>{who}</b> cleared the follow-up
        </>
      );
    case 'CREATED':
      return a.actor ? (
        <>
          <b>{who}</b> created the lead
        </>
      ) : (
        <b>New lead received</b>
      );
    case 'RE_ENQUIRY':
      return <b>Enquired again</b>;
    case 'CONVERTED':
      return (
        <>
          <b>{who}</b> converted the lead to a customer
        </>
      );
    case 'UPDATED':
      return (
        <>
          <b>{who}</b> updated details
        </>
      );
    default:
      return (
        <>
          <b>{who}</b> logged {a.type === 'NOTE' ? 'a note' : `a ${ACTIVITY_LABEL[a.type].toLowerCase()}`}
        </>
      );
  }
}

export function ActivityItem({
  activity: a,
  lead,
  compact,
}: {
  activity: LeadActivity;
  lead?: { id: string; name: string };
  compact?: boolean;
}) {
  const { icon: Icon, cls } = ICONS[a.type];
  const outcome = (a.metadata as { outcome?: string } | null)?.outcome;
  // For assignments, the headline already says who; only show a custom reason.
  const showContent =
    !!a.content &&
    a.type !== 'UPDATED' &&
    !(a.type === 'ASSIGNED' && /^(Assigned to|Auto-assigned)/.test(a.content));
  return (
    <li
      className={cn(
        'flex gap-3',
        compact ? 'rounded-lg px-2 py-2 hover:bg-slate-50' : 'relative pb-6 last:pb-0',
      )}
    >
      {!compact && (
        <span className="absolute top-9 bottom-0 left-4 w-px bg-slate-200 last:hidden" aria-hidden />
      )}
      <span className={cn('relative flex size-8 shrink-0 items-center justify-center rounded-full', cls)}>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600 [&_b]:font-medium [&_b]:text-slate-900">
          <span>{headline(a)}</span>
          {outcome && (
            <Badge tone={outcome === 'CONNECTED' ? 'green' : 'gray'}>
              {CALL_OUTCOMES[outcome] ?? outcome}
            </Badge>
          )}
          {lead && (
            <Link href={`/leads/${lead.id}`} className="text-brand-700 hover:underline">
              · {lead.name}
            </Link>
          )}
        </div>
        {showContent && (
          <p
            className={cn(
              'mt-1 text-sm whitespace-pre-line text-slate-700',
              compact && 'line-clamp-2 text-slate-500',
            )}
          >
            {readableNote(a.content!)}
          </p>
        )}
        <p className="mt-1 text-xs text-slate-400" title={formatDateTime(a.createdAt)}>
          {timeAgo(a.createdAt)}
        </p>
      </div>
    </li>
  );
}

export function ActivityTimeline({ activities }: { activities: LeadActivity[] }) {
  return (
    <ul className="relative">
      {activities.map((a) => (
        <ActivityItem key={a.id} activity={a} />
      ))}
    </ul>
  );
}

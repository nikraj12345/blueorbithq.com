'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { addDays, addHours, nextMonday, setHours, setMinutes, startOfHour } from 'date-fns';
import { Mail, MessageCircle, Phone, StickyNote, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/form-controls';
import { api, errorMessage } from '@/lib/api';
import { CALL_OUTCOMES } from '@/lib/constants';
import { formatFollowUp, fromDateTimeLocal, toDateTimeLocal } from '@/lib/format';
import { qk } from '@/lib/queries';
import type { LeadDetail } from '@/lib/types';
import { cn } from '@/lib/utils';

const TYPES = [
  {
    value: 'CALL',
    label: 'Call',
    icon: Phone,
    placeholder: 'What did you discuss? e.g. Needs 12 pickers, night shift, join in 2 weeks',
  },
  {
    value: 'WHATSAPP',
    label: 'WhatsApp',
    icon: MessageCircle,
    placeholder: 'What did you share? e.g. Sent brochure and price list',
  },
  { value: 'NOTE', label: 'Note', icon: StickyNote, placeholder: 'Add an internal note…' },
  {
    value: 'MEETING',
    label: 'Meeting',
    icon: UsersRound,
    placeholder: 'Who met, where, and what was decided?',
  },
  { value: 'EMAIL', label: 'Email', icon: Mail, placeholder: 'Summary of the email…' },
] as const;
type ActivityType = (typeof TYPES)[number]['value'];

export function quickFollowUps(): { label: string; date: Date }[] {
  const now = new Date();
  const at = (d: Date, h: number) => setMinutes(setHours(d, h), 0);
  return [
    { label: 'In 2 hours', date: startOfHour(addHours(now, 3)) },
    { label: 'Tomorrow 11 AM', date: at(addDays(now, 1), 11) },
    { label: 'In 3 days', date: at(addDays(now, 3), 11) },
    { label: 'Next Monday', date: at(nextMonday(now), 11) },
  ];
}

export function ActivityComposer({ lead }: { lead: LeadDetail }) {
  const qc = useQueryClient();
  const [type, setType] = useState<ActivityType>('CALL');
  const [content, setContent] = useState('');
  const [outcome, setOutcome] = useState('CONNECTED');
  const [followUp, setFollowUp] = useState('');
  const closed = lead.status === 'WON' || lead.status === 'LOST';

  const mutation = useMutation({
    mutationFn: () =>
      api<LeadDetail>(`/leads/${lead.id}/activities`, {
        method: 'POST',
        body: {
          type,
          content,
          outcome: type === 'CALL' ? outcome : undefined,
          nextFollowUpAt: followUp ? fromDateTimeLocal(followUp) : undefined,
        },
      }),
    onSuccess: (saved) => {
      qc.setQueryData(qk.lead(lead.id), saved);
      qc.invalidateQueries({ queryKey: qk.leads });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      toast.success(
        followUp ? `Saved · next follow-up ${formatFollowUp(fromDateTimeLocal(followUp))}` : 'Saved',
      );
      setContent('');
      setFollowUp('');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const current = TYPES.find((t) => t.value === type)!;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (content.trim()) mutation.mutate();
      }}
      className="space-y-3"
    >
      <div className="flex flex-wrap gap-1">
        {TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setType(t.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              type === t.value ? 'bg-brand-800 text-white' : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            <t.icon className="size-4" /> {t.label}
          </button>
        ))}
      </div>

      {type === 'CALL' && (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(CALL_OUTCOMES).map(([k, v]) => (
            <button
              key={k}
              type="button"
              onClick={() => setOutcome(k)}
              className={cn(
                'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                outcome === k
                  ? k === 'CONNECTED'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-400 bg-slate-100 text-slate-800'
                  : 'border-slate-200 text-slate-500 hover:border-slate-300',
              )}
            >
              {v}
            </button>
          ))}
        </div>
      )}

      <Textarea
        rows={3}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={current.placeholder}
        maxLength={5000}
      />

      {!closed && (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-3">
          <p className="mb-2 text-xs font-medium text-slate-600">Next follow-up</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {quickFollowUps().map((q) => {
              const v = toDateTimeLocal(q.date);
              return (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setFollowUp(followUp === v ? '' : v)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                    followUp === v
                      ? 'border-brand-300 bg-brand-50 text-brand-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                  )}
                >
                  {q.label}
                </button>
              );
            })}
            <Input
              type="datetime-local"
              value={followUp}
              min={toDateTimeLocal(new Date())}
              onChange={(e) => setFollowUp(e.target.value)}
              className="h-8 w-auto text-xs"
              aria-label="Custom follow-up date and time"
            />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {lead.status === 'NEW' && type !== 'NOTE'
            ? 'Logging a contact moves this lead to “Contacted”.'
            : ' '}
        </p>
        <Button type="submit" disabled={!content.trim()} loading={mutation.isPending}>
          Save {current.label.toLowerCase()}
        </Button>
      </div>
    </form>
  );
}

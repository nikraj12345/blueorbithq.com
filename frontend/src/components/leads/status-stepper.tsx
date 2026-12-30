'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, XCircle } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Select, Textarea } from '@/components/ui/form-controls';
import { api, errorMessage } from '@/lib/api';
import { LEAD_STATUS, LOST_REASONS, PIPELINE } from '@/lib/constants';
import { qk } from '@/lib/queries';
import type { LeadDetail, LeadStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Clickable pipeline: one click moves the lead to a stage; "Lost" asks for a reason. */
export function StatusStepper({ lead }: { lead: LeadDetail }) {
  const qc = useQueryClient();
  const [lostOpen, setLostOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  const mutation = useMutation({
    mutationFn: (body: { status: LeadStatus; lostReason?: string; note?: string }) =>
      api<LeadDetail>(`/leads/${lead.id}/status`, { method: 'POST', body }),
    onSuccess: (saved) => {
      qc.setQueryData(qk.lead(lead.id), saved);
      qc.invalidateQueries({ queryKey: qk.leads });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      toast.success(`Moved to ${LEAD_STATUS[saved.status].label}`);
      setLostOpen(false);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const currentIndex = PIPELINE.indexOf(lead.status);
  const isLost = lead.status === 'LOST';

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <ol className="shadow-card flex flex-1 scrollbar-thin overflow-x-auto rounded-xl border border-slate-200 bg-white p-1">
        {PIPELINE.map((s, i) => {
          const done = !isLost && i < currentIndex;
          const current = s === lead.status;
          return (
            <li key={s} className="min-w-fit flex-1">
              <button
                type="button"
                disabled={mutation.isPending || current}
                onClick={() => mutation.mutate({ status: s })}
                className={cn(
                  'flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors',
                  current && s === 'WON' && 'bg-emerald-600 text-white',
                  current && s !== 'WON' && 'bg-brand-800 text-white',
                  done && 'text-brand-700 hover:bg-brand-50',
                  !current && !done && 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                )}
                title={current ? 'Current stage' : `Move to ${LEAD_STATUS[s].label}`}
              >
                {done && <Check className="size-3.5" />}
                {LEAD_STATUS[s].label}
              </button>
            </li>
          );
        })}
      </ol>
      <Button
        variant={isLost ? 'danger' : 'secondary'}
        className={cn(!isLost && 'text-red-600 hover:text-red-700')}
        disabled={isLost || mutation.isPending}
        onClick={() => {
          setReason('');
          setNote('');
          setLostOpen(true);
        }}
      >
        <XCircle /> {isLost ? `Lost · ${lead.lostReason ?? ''}` : 'Mark lost'}
      </Button>

      <Dialog open={lostOpen} onOpenChange={setLostOpen}>
        <DialogContent
          size="sm"
          title="Mark lead as lost"
          description="The reason is used in the lost-leads report."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              mutation.mutate({ status: 'LOST', lostReason: reason, note: note || undefined });
            }}
            className="space-y-4"
          >
            <Field label="Reason" required>
              <Select value={reason} onChange={(e) => setReason(e.target.value)} required>
                <option value="" disabled>
                  Select a reason…
                </option>
                {LOST_REASONS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </Select>
            </Field>
            <Field label="Note (optional)">
              <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setLostOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" disabled={!reason} loading={mutation.isPending}>
                Mark lost
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

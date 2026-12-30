'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { api, errorMessage } from '@/lib/api';
import { ROLE_LABEL } from '@/lib/constants';
import { qk, useAssignable } from '@/lib/queries';

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  leadIds: string[];
  currentOwnerId?: string | null;
  onDone?: () => void;
}

/** Assign one lead (leadIds.length === 1) or many leads to a team member. */
export function AssignDialog(props: Props) {
  const { open, onOpenChange, leadIds } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="sm"
        title={leadIds.length === 1 ? 'Assign lead' : `Assign ${leadIds.length} leads`}
        description="The new owner will see the lead in their list right away."
      >
        {/* Content unmounts on close, so the form starts fresh each time. */}
        <AssignForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function AssignForm({ onOpenChange, leadIds, currentOwnerId, onDone }: Props) {
  const qc = useQueryClient();
  const assignable = useAssignable();
  const [ownerId, setOwnerId] = useState('');
  const [note, setNote] = useState('');
  const single = leadIds.length === 1;

  const mutation = useMutation({
    mutationFn: () =>
      single
        ? api(`/leads/${leadIds[0]}/assign`, { method: 'POST', body: { ownerId, note: note || undefined } })
        : api<{ assigned: number; skipped: number }>('/leads/bulk-assign', {
            method: 'POST',
            body: { leadIds, ownerId },
          }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: qk.leads });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      const name = assignable.data?.find((u) => u.id === ownerId)?.name;
      toast.success(
        single
          ? `Assigned to ${name}`
          : `${(res as { assigned: number }).assigned} lead(s) assigned to ${name}`,
      );
      onOpenChange(false);
      onDone?.();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  // Group options by team for readability.
  const options = (assignable.data ?? []).filter((u) => u.id !== currentOwnerId);
  const teamLeads = options.filter((u) => u.role === 'TEAM_LEAD');
  const byTeam = new Map<string, typeof options>();
  for (const u of options.filter((o) => o.role === 'SALES')) {
    const key = u.manager?.name ?? 'No team';
    byTeam.set(key, [...(byTeam.get(key) ?? []), u]);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ownerId) mutation.mutate();
      }}
      className="space-y-4"
    >
      <Field label="Assign to" required>
        <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} required>
          <option value="" disabled>
            Select a team member…
          </option>
          {teamLeads.length > 0 && (
            <optgroup label="Team leads">
              {teamLeads.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </optgroup>
          )}
          {[...byTeam.entries()].map(([team, users]) => (
            <optgroup key={team} label={`${team}'s team`}>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} · {ROLE_LABEL[u.role]}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      {single && (
        <Field label="Reason (optional)">
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Customer prefers Hindi speaker"
          />
        </Field>
      )}
      <DialogFooter>
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ownerId} loading={mutation.isPending}>
          Assign
        </Button>
      </DialogFooter>
    </form>
  );
}

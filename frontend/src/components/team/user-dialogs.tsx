'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Checkbox, Field, Input, Select } from '@/components/ui/form-controls';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/constants';
import { manageableRoles } from '@/lib/permissions';
import { qk, useAssignable, useManagerOptions } from '@/lib/queries';
import type { Role, TeamUser } from '@/lib/types';

/** Readable temporary password: letters + digits, no look-alike characters. */
export function generatePassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(10));
  const pick = (set: string, n: number) => set[n % set.length];
  return (
    Array.from(bytes.slice(0, 7), (b) => pick(letters, b)).join('') +
    Array.from(bytes.slice(7), (b) => pick(digits, b)).join('')
  );
}

const MANAGER_HINT: Partial<Record<Role, string>> = {
  SALES: 'Every sales person reports to a team lead.',
  TEAM_LEAD: 'Team leads report to an admin.',
  ACCOUNTS: 'Accounts reports to an admin.',
};

function PasswordField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Temporary password" required hint="They must set their own password at first sign-in.">
      <div className="flex gap-2">
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono" />
        <Button
          variant="secondary"
          size="icon"
          aria-label="Generate password"
          onClick={() => onChange(generatePassword())}
        >
          <RefreshCw />
        </Button>
        <Button
          variant="secondary"
          size="icon"
          aria-label="Copy password"
          onClick={() => navigator.clipboard.writeText(value).then(() => toast.success('Copied'))}
        >
          <Copy />
        </Button>
      </div>
    </Field>
  );
}

interface UserFormProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  user?: TeamUser;
  defaultRole?: Role;
  defaultManagerId?: string;
}

export function UserFormDialog(props: UserFormProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent size="md" title={props.user ? `Edit ${props.user.name}` : 'Add team member'}>
        <UserForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function UserForm({ onOpenChange, user: editing, defaultRole, defaultManagerId }: UserFormProps) {
  const me = useUser();
  const qc = useQueryClient();
  const roles = manageableRoles(me.role);
  const [name, setName] = useState(editing?.name ?? '');
  const [email, setEmail] = useState(editing?.email ?? '');
  const [phone, setPhone] = useState(editing?.phone ?? '');
  const [role, setRole] = useState<Role>(editing?.role ?? defaultRole ?? 'SALES');
  const [managerId, setManagerId] = useState(editing?.managerId ?? defaultManagerId ?? '');
  const [password, setPassword] = useState(generatePassword);
  const [receivesMetaLeads, setReceives] = useState(editing?.receivesMetaLeads ?? true);
  const [error, setError] = useState<string | null>(null);
  const managers = useManagerOptions(role, role !== 'SUPER_ADMIN');

  const mutation = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || (editing ? null : undefined),
        role,
        managerId: managerId || null,
        receivesMetaLeads: role === 'SALES' ? receivesMetaLeads : false,
      };
      return editing
        ? api<TeamUser>(`/users/${editing.id}`, { method: 'PATCH', body })
        : api<TeamUser>('/users', { method: 'POST', body: { ...body, password } });
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: qk.users });
      qc.invalidateQueries({ queryKey: qk.meta });
      if (!editing) {
        navigator.clipboard
          ?.writeText(`Email: ${saved.email}\nTemporary password: ${password}`)
          .catch(() => undefined);
        toast.success(`${saved.name} added. Sign-in details copied to clipboard.`);
      } else {
        toast.success('Changes saved');
      }
      onOpenChange(false);
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const needsManager = role !== 'SUPER_ADMIN' && role !== 'ADMIN';
  const canReceive = role === 'SALES'; // the round-robin only assigns to sales persons

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (needsManager && !managerId) return setError(MANAGER_HINT[role] ?? 'Select who they report to');
        mutation.mutate();
      }}
      className="space-y-4"
      noValidate
    >
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Phone">
          <Input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label="Work email" required className="sm:col-span-2">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Role" required>
          <Select
            value={role}
            onChange={(e) => {
              setRole(e.target.value as Role);
              setManagerId('');
            }}
            disabled={!!editing && !roles.includes(editing.role)}
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </Field>
        {needsManager && (
          <Field label="Reports to" required hint={MANAGER_HINT[role]}>
            <Select value={managerId} onChange={(e) => setManagerId(e.target.value)}>
              <option value="" disabled>
                Select…
              </option>
              {managers.data
                ?.filter((m) => m.id !== editing?.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {ROLE_LABEL[m.role]}
                  </option>
                ))}
            </Select>
          </Field>
        )}
      </div>
      {canReceive && (
        <Checkbox
          checked={receivesMetaLeads}
          onChange={(e) => setReceives(e.target.checked)}
          label="Include in the Meta lead round-robin (gets new ad leads automatically)"
        />
      )}
      {!editing && <PasswordField value={password} onChange={setPassword} />}
      <DialogFooter>
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {editing ? 'Save changes' : 'Add member'}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ResetPasswordDialog({ user, onClose }: { user: TeamUser | null; onClose: () => void }) {
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        size="sm"
        title={`Reset password for ${user?.name ?? ''}`}
        description="All their sessions are signed out. Share the new password with them privately."
      >
        {user && <ResetPasswordForm user={user} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordForm({ user, onClose }: { user: TeamUser; onClose: () => void }) {
  const [password, setPassword] = useState(generatePassword);
  const mutation = useMutation({
    mutationFn: () => api(`/users/${user.id}/reset-password`, { method: 'POST', body: { password } }),
    onSuccess: () => {
      navigator.clipboard?.writeText(password).catch(() => undefined);
      toast.success(`Password reset. ${user.name} is signed out everywhere; new password copied.`);
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
      className="space-y-4"
    >
      <PasswordField value={password} onChange={setPassword} />
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          Reset password
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DeactivateDialog({ user, onClose }: { user: TeamUser | null; onClose: () => void }) {
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        size="sm"
        title={`Deactivate ${user?.name ?? ''}?`}
        description="They are signed out immediately and can no longer log in. History is kept; you can reactivate them later."
      >
        {user && <DeactivateForm user={user} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function DeactivateForm({ user, onClose }: { user: TeamUser; onClose: () => void }) {
  const qc = useQueryClient();
  const assignable = useAssignable();
  const [reassignToId, setReassign] = useState('');
  const [needsReassign, setNeedsReassign] = useState<string | null>(
    user.openLeads > 0
      ? `${user.name} has ${user.openLeads} open lead(s). Choose who takes them over.`
      : null,
  );

  const mutation = useMutation({
    mutationFn: () =>
      api(`/users/${user.id}/deactivate`, {
        method: 'POST',
        body: { reassignToId: reassignToId || undefined },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.users });
      qc.invalidateQueries({ queryKey: qk.leads });
      qc.invalidateQueries({ queryKey: qk.meta });
      toast.success(`${user.name} deactivated`);
      onClose();
    },
    onError: (err) => {
      // The server also counts customers, which the list doesn't show.
      if (err instanceof ApiError && err.code === 'REASSIGN_REQUIRED') setNeedsReassign(err.message);
      else toast.error(errorMessage(err));
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
      className="space-y-4"
    >
      {needsReassign && (
        <>
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
            {needsReassign}
          </p>
          <Field label="Hand over to" required>
            <Select value={reassignToId} onChange={(e) => setReassign(e.target.value)} required>
              <option value="" disabled>
                Select a team member…
              </option>
              {assignable.data
                ?.filter((u) => u.id !== user.id)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {ROLE_LABEL[u.role]}
                  </option>
                ))}
            </Select>
          </Field>
        </>
      )}
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="danger"
          disabled={!!needsReassign && !reassignToId}
          loading={mutation.isPending}
        >
          Deactivate
        </Button>
      </DialogFooter>
    </form>
  );
}

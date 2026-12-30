'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Megaphone, MoreHorizontal, Pencil, Plus, Power, UserPlus, UsersRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DeactivateDialog, ResetPasswordDialog, UserFormDialog } from '@/components/team/user-dialogs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Checkbox } from '@/components/ui/form-controls';
import { Avatar, EmptyState, PageHeader, Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { ROLE_LABEL, ROLE_TONE } from '@/lib/constants';
import { timeAgo } from '@/lib/format';
import { can, manageableRoles } from '@/lib/permissions';
import { qk, useUsers } from '@/lib/queries';
import type { Role, TeamUser } from '@/lib/types';
import { cn } from '@/lib/utils';

export default function TeamPage() {
  const me = useUser();
  const qc = useQueryClient();
  const [showInactive, setShowInactive] = useState(false);
  const { data, isLoading } = useUsers({ pageSize: 100, isActive: showInactive ? undefined : true });
  const [form, setForm] = useState<{ user?: TeamUser; role?: Role; managerId?: string } | null>(null);
  const [resetUser, setResetUser] = useState<TeamUser | null>(null);
  const [deactivateUser, setDeactivateUser] = useState<TeamUser | null>(null);
  const canManage = can.manageUsers(me.role);
  const manageable = manageableRoles(me.role);

  const activate = useMutation({
    mutationFn: (u: TeamUser) => api(`/users/${u.id}/activate`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.users });
      toast.success('Reactivated');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  // Build the hierarchy: leadership → team leads with their sales people → accounts.
  const groups = useMemo(() => {
    const users = data?.items ?? [];
    const leadership = users.filter((u) => u.role === 'SUPER_ADMIN' || u.role === 'ADMIN');
    const teamLeads = users.filter((u) => u.role === 'TEAM_LEAD');
    const sales = users.filter((u) => u.role === 'SALES');
    const teams = teamLeads.map((tl) => ({ lead: tl, members: sales.filter((s) => s.managerId === tl.id) }));
    const placed = new Set(teams.flatMap((t) => t.members.map((m) => m.id)));
    // A team lead viewing their own team only receives their reports.
    const orphanSales = sales.filter((s) => !placed.has(s.id));
    const accounts = users.filter((u) => u.role === 'ACCOUNTS');
    return { leadership, teams, orphanSales, accounts };
  }, [data]);

  const actions = (u: TeamUser) => {
    if (!canManage || u.id === me.id || !manageable.includes(u.role)) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${u.name}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setForm({ user: u })}>
            <Pencil /> Edit
          </DropdownMenuItem>
          {u.isActive && (
            <DropdownMenuItem onSelect={() => setResetUser(u)}>
              <KeyRound /> Reset password
            </DropdownMenuItem>
          )}
          {u.isActive ? (
            <DropdownMenuItem destructive onSelect={() => setDeactivateUser(u)}>
              <Power /> Deactivate
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => activate.mutate(u)}>
              <Power /> Reactivate
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const row = (u: TeamUser, indent = false) => (
    <li
      key={u.id}
      className={cn(
        'flex items-center gap-3 px-5 py-3',
        indent && 'pl-10 sm:pl-14',
        !u.isActive && 'opacity-55',
      )}
    >
      <Avatar name={u.name} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-900">{u.name}</span>
          <Badge tone={ROLE_TONE[u.role]}>{ROLE_LABEL[u.role]}</Badge>
          {!u.isActive && <Badge tone="gray">Inactive</Badge>}
          {u.mustChangePassword && u.isActive && <Badge tone="amber">Pending first sign-in</Badge>}
          {u.receivesMetaLeads && u.isActive && (
            <span title="In the Meta lead rotation" className="text-brand-600">
              <Megaphone className="size-3.5" />
            </span>
          )}
          {u.id === me.id && <span className="text-xs text-slate-400">(you)</span>}
        </div>
        <p className="truncate text-xs text-slate-500">
          {u.email}
          {u.phone && ` · ${u.phone}`}
        </p>
      </div>
      <div className="hidden text-right sm:block">
        {(u.role === 'SALES' || u.role === 'TEAM_LEAD') && (
          <p className="text-sm font-medium text-slate-800">{u.openLeads} open leads</p>
        )}
        <p className="text-xs text-slate-400">
          {u.lastLoginAt ? `Active ${timeAgo(u.lastLoginAt)}` : 'Never signed in'}
        </p>
      </div>
      {actions(u)}
    </li>
  );

  return (
    <>
      <PageHeader
        title="Team"
        description="Super Admin → Team Leads → Sales Representatives; Accounts reports to Super Admin."
        actions={
          <>
            <Checkbox
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              label="Show inactive"
            />
            {canManage && (
              <Button onClick={() => setForm({})}>
                <Plus /> Add member
              </Button>
            )}
          </>
        }
      />

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : !data?.items.length ? (
        <Card>
          <EmptyState icon={UsersRound} title="No team members yet" />
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.leadership.length > 0 && (
            <Card>
              <CardHeader title="Leadership" />
              <ul className="divide-y divide-slate-100">{groups.leadership.map((u) => row(u))}</ul>
            </Card>
          )}

          {groups.teams.map(({ lead, members }) => (
            <Card key={lead.id}>
              <CardHeader
                title={`${lead.name.split(' ')[0]}'s sales team`}
                description={`${members.filter((m) => m.isActive).length} sales person(s) · ${
                  members.reduce((n, m) => n + m.openLeads, 0) + lead.openLeads
                } open leads`}
                action={
                  canManage && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setForm({ role: 'SALES', managerId: lead.id })}
                    >
                      <UserPlus /> Add sales person
                    </Button>
                  )
                }
              />
              <ul className="divide-y divide-slate-100">
                {row(lead)}
                {members.map((m) => row(m, true))}
                {members.length === 0 && (
                  <li className="px-14 py-3 text-sm text-slate-400">No sales people yet</li>
                )}
              </ul>
            </Card>
          ))}

          {groups.orphanSales.length > 0 && (
            <Card>
              <CardHeader title={me.role === 'TEAM_LEAD' ? 'My team' : 'Sales (no team lead)'} />
              <ul className="divide-y divide-slate-100">{groups.orphanSales.map((u) => row(u))}</ul>
            </Card>
          )}

          {groups.accounts.length > 0 && (
            <Card>
              <CardHeader title="Accounts" />
              <ul className="divide-y divide-slate-100">{groups.accounts.map((u) => row(u))}</ul>
            </Card>
          )}
        </div>
      )}

      <UserFormDialog
        open={!!form}
        onOpenChange={(o) => !o && setForm(null)}
        user={form?.user}
        defaultRole={form?.role}
        defaultManagerId={form?.managerId}
      />
      <ResetPasswordDialog user={resetUser} onClose={() => setResetUser(null)} />
      <DeactivateDialog user={deactivateUser} onClose={() => setDeactivateUser(null)} />
    </>
  );
}

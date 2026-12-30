'use client';

import { useQuery } from '@tanstack/react-query';
import { Check, Minus, UsersRound } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Avatar, EmptyState, Skeleton } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/constants';
import { can } from '@/lib/permissions';
import type { Paginated, TeamUser } from '@/lib/types';
import { cn } from '@/lib/utils';

/** What each role can do in the features that exist today. The API enforces all of it. */
const ACCESS: [feature: string, teamLead: string, sales: string, accounts: string][] = [
  ['Dashboard', 'Own team', 'Own work', 'Properties only'],
  ['See leads', 'Own team', 'Own only', ''],
  ['Add and update leads', 'Own team', 'Own only', ''],
  ['Assign or move leads', 'Within team', '', ''],
  ['Export leads', 'Own team', '', ''],
  ['Customers', 'Own team', 'Own only', 'View all'],
  ['Properties', 'View, add, edit', 'View, add, edit', 'View only'],
  ['Meta ads and AI insights', 'View', '', ''],
  ['Team list', 'Own team', '', ''],
  ['Users, Meta settings, audit log', '', '', ''],
];

export default function OrgChartPage() {
  const user = useUser();
  const allowed = can.viewOrgChart(user.role);
  const { data, isLoading } = useQuery({
    queryKey: ['org-chart'],
    queryFn: () => api<Paginated<TeamUser>>('/users', { query: { pageSize: 100, isActive: true } }),
    enabled: allowed,
  });

  if (!allowed) {
    return <EmptyState icon={UsersRound} title="Only the Super Admin can see the org chart" />;
  }
  if (isLoading || !data) return <Skeleton className="h-96 rounded-[18px]" />;

  const people = data.items;
  const heads = people.filter((u) => u.role === 'SUPER_ADMIN');
  const admins = people.filter((u) => u.role === 'ADMIN');
  const leads = people.filter((u) => u.role === 'TEAM_LEAD');
  const accounts = people.filter((u) => u.role === 'ACCOUNTS');
  const reportsOf = (id: string) => people.filter((u) => u.role === 'SALES' && u.managerId === id);
  const unplaced = people.filter((u) => u.role === 'SALES' && !leads.some((l) => l.id === u.managerId));

  return (
    <div className="space-y-4">
      <Card className="overflow-x-auto p-6">
        <div className="mx-auto flex w-max min-w-full flex-col items-center">
          <div className="flex gap-3">
            {heads.map((u) => (
              <Person key={u.id} user={u} dark />
            ))}
          </div>
          <span className="h-6 w-px bg-slate-300" />
          <div className="flex items-start justify-center gap-4 border-t border-slate-300 pt-6">
            {admins.length > 0 && <Branch title="Admins" members={admins} />}
            {leads.map((lead) => (
              <Branch key={lead.id} head={lead} title="Sales team" members={reportsOf(lead.id)} />
            ))}
            {accounts.length > 0 && <Branch title="Accounts" members={accounts} />}
            {unplaced.length > 0 && <Branch title="No team lead" members={unplaced} />}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Who can do what" description="Super Admin can do everything" />
        <CardContent className="px-2 pt-0">
          <Table>
            <THead>
              <TR>
                <TH>Feature</TH>
                <TH>Team Lead</TH>
                <TH>Sales Representative</TH>
                <TH>Accounts</TH>
              </TR>
            </THead>
            <TBody>
              {ACCESS.map(([feature, ...cells]) => (
                <TR key={feature}>
                  <TD className="font-medium text-slate-900">{feature}</TD>
                  {cells.map((cell, i) => (
                    <TD key={i}>
                      {cell ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Check className="size-3.5 text-[#16a34a]" /> {cell}
                        </span>
                      ) : (
                        <Minus className="size-3.5 text-slate-300" aria-label="No access" />
                      )}
                    </TD>
                  ))}
                </TR>
              ))}
            </TBody>
          </Table>
          <p className="px-4 pt-3 text-xs text-slate-500">
            Payments, bookings and commissions are not built yet, so Accounts is view-only for now.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Branch({ head, title, members }: { head?: TeamUser; title: string; members: TeamUser[] }) {
  return (
    <div className="flex w-52 flex-col items-center gap-2">
      {head ? (
        <Person user={head} highlight />
      ) : (
        <div className="bg-gold-100 text-gold-700 w-full rounded-[14px] px-3 py-3 text-center font-semibold">
          {title}
        </div>
      )}
      {members.length > 0 && <span className="h-3 w-px bg-slate-300" />}
      <div className="flex w-full flex-col gap-2 rounded-[14px] bg-slate-100 p-2 empty:hidden">
        {members.map((m) => (
          <Person key={m.id} user={m} />
        ))}
      </div>
    </div>
  );
}

function Person({ user, dark, highlight }: { user: TeamUser; dark?: boolean; highlight?: boolean }) {
  return (
    <div
      className={cn(
        'flex w-full min-w-52 items-center gap-2.5 rounded-[14px] border bg-white px-3 py-2.5',
        highlight ? 'border-gold-500 border-2' : 'border-slate-200',
        dark && 'border-brand-900 bg-brand-900 text-white',
      )}
    >
      <Avatar name={user.name} size="sm" />
      <div className="min-w-0">
        <p className="truncate font-semibold">{user.name}</p>
        <p className={cn('truncate text-[11px]', dark ? 'text-[#9aa7c7]' : 'text-slate-500')}>
          {ROLE_LABEL[user.role]}
        </p>
      </div>
    </div>
  );
}

'use client';

import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { EmptyState, PageHeader, Pagination, Skeleton } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { formatDateTime } from '@/lib/format';
import { useAuditLogs } from '@/lib/queries';
import { useUrlState } from '@/lib/use-url-state';
import type { AuditLogEntry } from '@/lib/types';
import { cn } from '@/lib/utils';

const ENTITY_LINK: Record<string, (id: string) => string> = {
  lead: (id) => `/leads/${id}`,
  customer: (id) => `/customers/${id}`,
  property: (id) => `/properties/${id}`,
};
const ENTITY_TYPES = ['lead', 'customer', 'property', 'user', 'session'];

function ChangeSummary({ changes }: { changes: AuditLogEntry['changes'] }) {
  const [open, setOpen] = useState(false);
  if (!changes || Object.keys(changes).length === 0) return <span className="text-slate-400">—</span>;
  const keys = Object.keys(changes);
  return (
    <div className="max-w-md">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="text-brand-700 text-left text-xs hover:underline"
      >
        {keys.slice(0, 4).join(', ')}
        {keys.length > 4 && ` +${keys.length - 4}`}
      </button>
      {open && (
        <pre className="mt-1 max-h-60 overflow-auto rounded-md bg-slate-50 p-2 text-[11px] leading-relaxed text-slate-700">
          {JSON.stringify(changes, null, 2)}
        </pre>
      )}
    </div>
  );
}

export default function AuditPage() {
  return (
    <Suspense>
      <AuditScreen />
    </Suspense>
  );
}

function AuditScreen() {
  const [state, setState] = useUrlState(['entityType', 'action', 'page'] as const);
  const { data, isLoading, isFetching } = useAuditLogs({
    entityType: state.entityType || undefined,
    action: state.action || undefined,
    page: Number(state.page) || 1,
    pageSize: 50,
  });

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Who changed what, and when. Entries cannot be edited or deleted."
      />
      <Card>
        <div className="flex flex-col gap-2 border-b border-slate-100 p-4 sm:flex-row">
          <Select
            value={state.entityType}
            onChange={(e) => setState({ entityType: e.target.value })}
            className="sm:w-48"
          >
            <option value="">All records</option>
            {ENTITY_TYPES.map((t) => (
              <option key={t} value={t} className="capitalize">
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </option>
            ))}
          </Select>
          <Select
            value={state.action}
            onChange={(e) => setState({ action: e.target.value })}
            className="sm:w-48"
          >
            <option value="">All actions</option>
            {['lead.', 'customer.', 'property.', 'user.', 'auth.'].map((a) => (
              <option key={a} value={a}>
                {a.replace('.', '')} actions
              </option>
            ))}
          </Select>
        </div>
        {isLoading ? (
          <div className="p-4">
            <Skeleton className="h-64" />
          </div>
        ) : !data?.items.length ? (
          <EmptyState icon={KeyRound} title="No audit entries" />
        ) : (
          <div className={cn(isFetching && 'opacity-60')}>
            <Table>
              <THead>
                <TR>
                  <TH>When</TH>
                  <TH>Who</TH>
                  <TH>Action</TH>
                  <TH>Record</TH>
                  <TH>Changes</TH>
                  <TH>IP</TH>
                </TR>
              </THead>
              <TBody>
                {data.items.map((a) => {
                  const href = a.entityId && ENTITY_LINK[a.entityType]?.(a.entityId);
                  return (
                    <TR key={a.id}>
                      <TD className="text-xs whitespace-nowrap text-slate-600">
                        {formatDateTime(a.createdAt)}
                      </TD>
                      <TD className="whitespace-nowrap">
                        {a.actor?.name ?? <span className="text-slate-400">System</span>}
                      </TD>
                      <TD>
                        <Badge
                          tone={
                            a.action.includes('delete') || a.action.includes('deactivate') ? 'red' : 'gray'
                          }
                        >
                          {a.action}
                        </Badge>
                      </TD>
                      <TD className="text-sm capitalize">
                        {href ? (
                          <Link href={href} className="text-brand-700 hover:underline">
                            {a.entityType}
                          </Link>
                        ) : (
                          a.entityType
                        )}
                      </TD>
                      <TD>
                        <ChangeSummary changes={a.changes} />
                      </TD>
                      <TD className="font-mono text-xs text-slate-500">{a.ipAddress ?? '—'}</TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
            <Pagination
              page={data.page}
              totalPages={data.totalPages}
              total={data.total}
              pageSize={data.pageSize}
              onPage={(p) => setState({ page: p }, { resetPage: false })}
            />
          </div>
        )}
      </Card>
    </>
  );
}

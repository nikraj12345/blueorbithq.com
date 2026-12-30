'use client';

import { Contact, MessageCircle, Plus, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { CustomerFormDialog } from '@/components/customers/customer-form-dialog';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/form-controls';
import { Avatar, EmptyState, Pagination, SegmentedTabs, Skeleton } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useUser } from '@/lib/auth';
import { CUSTOMER_TYPE } from '@/lib/constants';
import { formatBudget, formatDate, formatPhone, whatsappLink } from '@/lib/format';
import { can } from '@/lib/permissions';
import { useCustomers } from '@/lib/queries';
import type { CustomerType } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';
import { useUrlState } from '@/lib/use-url-state';
import { cn } from '@/lib/utils';

export default function CustomersPage() {
  return (
    <Suspense>
      <CustomersScreen />
    </Suspense>
  );
}

function CustomersScreen() {
  const user = useUser();
  const router = useRouter();
  const [state, setState] = useUrlState(['q', 'type', 'page'] as const);
  const [search, setSearch] = useState(state.q);
  const debounced = useDebounced(search);
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    if (debounced !== state.q) setState({ q: debounced });
  }, [debounced, state.q, setState]);

  const { data, isLoading, isFetching } = useCustomers({
    q: state.q || undefined,
    type: state.type || undefined,
    page: Number(state.page) || 1,
    pageSize: 25,
  });

  return (
    <>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-5 pb-3">
          <div>
            <h3 className="text-base font-semibold">Customer directory & communications</h3>
            <p className="text-xs text-slate-500">Client profiles, account type and WhatsApp messaging</p>
          </div>
          <SegmentedTabs
            value={state.type || 'ALL'}
            onChange={(v) => setState({ type: v === 'ALL' ? null : v })}
            items={[
              { value: 'ALL', label: 'All' },
              ...(Object.keys(CUSTOMER_TYPE) as CustomerType[]).map((t) => ({
                value: t as string,
                label: CUSTOMER_TYPE[t].label,
              })),
            ]}
          />
        </div>
        <div className="flex flex-col gap-2 px-6 pb-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone or email…"
              className="pl-9"
            />
          </div>
          {can.editCustomers(user.role) && (
            <Button onClick={() => setAddOpen(true)}>
              <Plus /> Add customer
            </Button>
          )}
        </div>
        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={Contact}
            title="No customers yet"
            description="Convert a qualified lead to a customer from the lead page, or add one here."
          />
        ) : (
          <div className={cn(isFetching && 'opacity-60')}>
            <Table>
              <THead>
                <TR>
                  <TH>Customer</TH>
                  <TH>Type</TH>
                  <TH>Budget</TH>
                  <TH>Preferred localities</TH>
                  <TH>Owner</TH>
                  <TH className="text-right">Leads</TH>
                  <TH className="text-right">Added</TH>
                  <TH>Action</TH>
                </TR>
              </THead>
              <TBody>
                {data.items.map((c) => (
                  <TR
                    key={c.id}
                    className="cursor-pointer hover:bg-slate-50"
                    onClick={() => router.push(`/customers/${c.id}`)}
                  >
                    <TD>
                      <div className="flex items-center gap-3">
                        <Avatar name={c.name} />
                        <div>
                          <p className="font-medium text-slate-900">{c.name}</p>
                          <p className="text-xs text-slate-500">{formatPhone(c.phone)}</p>
                        </div>
                      </div>
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-1">
                        {c.types.map((t) => (
                          <Badge key={t} tone={CUSTOMER_TYPE[t].tone}>
                            {CUSTOMER_TYPE[t].label}
                          </Badge>
                        ))}
                      </div>
                    </TD>
                    <TD className="whitespace-nowrap">{formatBudget(c.budgetMin, c.budgetMax)}</TD>
                    <TD className="max-w-56 truncate text-slate-600">
                      {c.preferredLocations.join(', ') || '—'}
                    </TD>
                    <TD>{c.owner?.name ?? <span className="text-slate-400">—</span>}</TD>
                    <TD className="text-right">{c._count?.leads ?? 0}</TD>
                    <TD className="text-right text-xs text-slate-500">{formatDate(c.createdAt)}</TD>
                    <TD onClick={(e) => e.stopPropagation()}>
                      <a
                        href={whatsappLink(c.phone)}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                      >
                        <MessageCircle /> Message
                      </a>
                    </TD>
                  </TR>
                ))}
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
      <CustomerFormDialog open={addOpen} onOpenChange={setAddOpen} />
    </>
  );
}

'use client';

import { ArrowLeft, Contact, MessageCircle, Pencil, Phone } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { CustomerFormDialog } from '@/components/customers/customer-form-dialog';
import { LeadStatusBadge } from '@/components/leads/lead-badges';
import { Badge } from '@/components/ui/badge';
import { SourceLabel } from '@/components/ui/brand-icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, InfoRow } from '@/components/ui/card';
import { Avatar, EmptyState, Skeleton } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useUser } from '@/lib/auth';
import { CUSTOMER_TYPE, PROPERTY_TYPE } from '@/lib/constants';
import { formatBudget, formatDate, formatPhone, whatsappLink } from '@/lib/format';
import { can } from '@/lib/permissions';
import { useCustomer } from '@/lib/queries';

export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const user = useUser();
  const { data: c, isLoading } = useCustomer(id);
  const [editOpen, setEditOpen] = useState(false);

  if (isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (!c) {
    return (
      <Card>
        <EmptyState
          icon={Contact}
          title="Customer not found"
          action={
            <Link href="/customers" className={buttonVariants({ variant: 'secondary' })}>
              Back to customers
            </Link>
          }
        />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Link
        href="/customers"
        className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="size-4" /> Customers
      </Link>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <Avatar name={c.name} size="lg" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{c.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {c.types.map((t) => (
                <Badge key={t} tone={CUSTOMER_TYPE[t].tone}>
                  {CUSTOMER_TYPE[t].label}
                </Badge>
              ))}
              <span className="text-sm text-slate-500">· Customer since {formatDate(c.createdAt)}</span>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          {user.role !== 'ACCOUNTS' && (
            <>
              <a href={`tel:${c.phone}`} className={buttonVariants()}>
                <Phone /> Call
              </a>
              <a
                href={whatsappLink(c.phone)}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: 'secondary' })}
              >
                <MessageCircle className="text-[#25D366]" /> WhatsApp
              </a>
            </>
          )}
          {can.editCustomers(user.role) && (
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              <Pencil /> Edit
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Profile" />
            <CardContent className="py-2">
              <dl className="divide-y divide-slate-100">
                <InfoRow label="Phone">{formatPhone(c.phone)}</InfoRow>
                {c.alternatePhone && <InfoRow label="Alternate">{formatPhone(c.alternatePhone)}</InfoRow>}
                <InfoRow label="Email">{c.email ?? '—'}</InfoRow>
                <InfoRow label="City">{c.city ?? '—'}</InfoRow>
                <InfoRow label="Address">{c.address ?? '—'}</InfoRow>
                <InfoRow label="Owner">{c.owner?.name ?? '—'}</InfoRow>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="Preferences" />
            <CardContent className="py-2">
              <dl className="divide-y divide-slate-100">
                <InfoRow label="Budget">{formatBudget(c.budgetMin, c.budgetMax)}</InfoRow>
                <InfoRow label="Localities">{c.preferredLocations.join(', ') || '—'}</InfoRow>
                <InfoRow label="Mandate categories">
                  {c.preferredPropertyTypes.map((t) => PROPERTY_TYPE[t]).join(', ') || '—'}
                </InfoRow>
              </dl>
            </CardContent>
          </Card>
          {c.notes && (
            <Card className="border-amber-200 bg-amber-50/50">
              <CardContent>
                <p className="mb-1 text-xs font-semibold tracking-wider text-amber-800 uppercase">
                  Important notes
                </p>
                <p className="text-sm whitespace-pre-line text-amber-950">{c.notes}</p>
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="lg:col-span-2">
          <CardHeader title="Related leads" description="Every enquiry from this customer" />
          {c.leads.length === 0 ? (
            <EmptyState icon={Contact} title="No leads linked" />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Source</TH>
                  <TH>Requirement</TH>
                  <TH>Status</TH>
                  <TH>Owner</TH>
                  <TH className="text-right">Received</TH>
                </TR>
              </THead>
              <TBody>
                {c.leads.map((l) => (
                  <TR key={l.id} className="hover:bg-slate-50">
                    <TD>
                      <Link href={`/leads/${l.id}`}>
                        <SourceLabel source={l.source} />
                      </Link>
                    </TD>
                    <TD>
                      <Link href={`/leads/${l.id}`} className="hover:underline">
                        {l.configuration ?? '—'}
                        {l.interestedProperty && (
                          <span className="block text-xs text-slate-500">{l.interestedProperty.title}</span>
                        )}
                      </Link>
                    </TD>
                    <TD>
                      <LeadStatusBadge status={l.status} />
                    </TD>
                    <TD>{l.owner?.name ?? '—'}</TD>
                    <TD className="text-right text-xs text-slate-500">{formatDate(l.createdAt)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </div>
      <CustomerFormDialog open={editOpen} onOpenChange={setEditOpen} customer={c} />
    </div>
  );
}

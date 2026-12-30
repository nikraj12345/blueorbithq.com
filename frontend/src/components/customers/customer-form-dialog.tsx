'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { CUSTOMER_TYPE, PROPERTY_TYPE, ROLE_LABEL } from '@/lib/constants';
import { formatINR } from '@/lib/format';
import { can } from '@/lib/permissions';
import { qk, useAssignable } from '@/lib/queries';
import type { CustomerDetail, CustomerType, PropertyType } from '@/lib/types';
import { cn } from '@/lib/utils';

interface State {
  name: string;
  phone: string;
  alternatePhone: string;
  email: string;
  city: string;
  address: string;
  types: CustomerType[];
  budgetMin: string;
  budgetMax: string;
  preferredLocations: string;
  preferredPropertyTypes: PropertyType[];
  notes: string;
  ownerId: string;
}

const empty: State = {
  name: '',
  phone: '',
  alternatePhone: '',
  email: '',
  city: '',
  address: '',
  types: ['BUYER'],
  budgetMin: '',
  budgetMax: '',
  preferredLocations: '',
  preferredPropertyTypes: [],
  notes: '',
  ownerId: '',
};

function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Record<T, string>;
  value: T[];
  onChange: (v: T[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {(Object.keys(options) as T[]).map((k) => {
        const on = value.includes(k);
        return (
          <button
            key={k}
            type="button"
            onClick={() => onChange(on ? value.filter((v) => v !== k) : [...value, k])}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              on
                ? 'border-brand-300 bg-brand-50 text-brand-800'
                : 'border-slate-200 text-slate-600 hover:border-slate-300',
            )}
          >
            {options[k]}
          </button>
        );
      })}
    </div>
  );
}

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customer?: CustomerDetail;
}

export function CustomerFormDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent size="lg" title={props.customer ? 'Edit customer' : 'Add customer'}>
        <CustomerForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function CustomerForm({ onOpenChange, customer }: Props) {
  const user = useUser();
  const router = useRouter();
  const qc = useQueryClient();
  const isEdit = !!customer;
  const canPickOwner = can.assignLeads(user.role);
  const assignable = useAssignable(canPickOwner);
  const [error, setError] = useState<string | null>(null);
  const [s, setS] = useState<State>(() =>
    customer
      ? {
          name: customer.name,
          phone: customer.phone,
          alternatePhone: customer.alternatePhone ?? '',
          email: customer.email ?? '',
          city: customer.city ?? '',
          address: customer.address ?? '',
          types: customer.types,
          budgetMin: customer.budgetMin?.toString() ?? '',
          budgetMax: customer.budgetMax?.toString() ?? '',
          preferredLocations: customer.preferredLocations.join(', '),
          preferredPropertyTypes: customer.preferredPropertyTypes,
          notes: customer.notes ?? '',
          ownerId: customer.ownerId ?? '',
        }
      : { ...empty, ownerId: user.role === 'TEAM_LEAD' ? user.id : '' },
  );

  const set = <K extends keyof State>(k: K, v: State[K]) => setS((p) => ({ ...p, [k]: v }));

  const mutation = useMutation({
    mutationFn: () => {
      const num = (v: string) => (v.trim() === '' ? (isEdit ? null : undefined) : Number(v));
      const str = (v: string) => (v.trim() === '' ? (isEdit ? null : undefined) : v.trim());
      const body = {
        name: s.name.trim(),
        phone: s.phone.trim(),
        alternatePhone: str(s.alternatePhone),
        email: str(s.email),
        city: str(s.city),
        address: str(s.address),
        types: s.types,
        budgetMin: num(s.budgetMin),
        budgetMax: num(s.budgetMax),
        preferredLocations: s.preferredLocations
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        preferredPropertyTypes: s.preferredPropertyTypes,
        notes: str(s.notes),
        ownerId: canPickOwner && s.ownerId ? s.ownerId : undefined,
      };
      return isEdit
        ? api<CustomerDetail>(`/customers/${customer.id}`, { method: 'PATCH', body })
        : api<CustomerDetail>('/customers', { method: 'POST', body });
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: qk.customers });
      qc.setQueryData(qk.customer(saved.id), saved);
      toast.success(isEdit ? 'Customer updated' : 'Customer added');
      onOpenChange(false);
      if (!isEdit) router.push(`/customers/${saved.id}`);
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const typeLabels = Object.fromEntries(
    Object.entries(CUSTOMER_TYPE).map(([k, v]) => [k, v.label]),
  ) as Record<CustomerType, string>;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (s.types.length === 0) return setError('Select at least one customer type');
        mutation.mutate();
      }}
      noValidate
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" required>
          <Input value={s.name} onChange={(e) => set('name', e.target.value)} autoFocus />
        </Field>
        <Field label="Phone" required>
          <Input inputMode="tel" value={s.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field label="Alternate phone">
          <Input
            inputMode="tel"
            value={s.alternatePhone}
            onChange={(e) => set('alternatePhone', e.target.value)}
          />
        </Field>
        <Field label="Email">
          <Input type="email" value={s.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="Customer type" required className="sm:col-span-2">
          <Chips options={typeLabels} value={s.types} onChange={(v) => set('types', v)} />
        </Field>
        <Field label="Budget from (₹)" hint={s.budgetMin ? formatINR(Number(s.budgetMin)) : undefined}>
          <Input
            type="number"
            min={0}
            value={s.budgetMin}
            onChange={(e) => set('budgetMin', e.target.value)}
          />
        </Field>
        <Field label="Budget up to (₹)" hint={s.budgetMax ? formatINR(Number(s.budgetMax)) : undefined}>
          <Input
            type="number"
            min={0}
            value={s.budgetMax}
            onChange={(e) => set('budgetMax', e.target.value)}
          />
        </Field>
        <Field label="Preferred localities" hint="Separate with commas" className="sm:col-span-2">
          <Input
            value={s.preferredLocations}
            onChange={(e) => set('preferredLocations', e.target.value)}
            placeholder="Sector 150, Sector 137"
          />
        </Field>
        <Field label="Preferred property types" className="sm:col-span-2">
          <Chips
            options={PROPERTY_TYPE}
            value={s.preferredPropertyTypes}
            onChange={(v) => set('preferredPropertyTypes', v)}
          />
        </Field>
        <Field label="City">
          <Input value={s.city} onChange={(e) => set('city', e.target.value)} />
        </Field>
        {canPickOwner && (
          <Field label="Owner">
            <Select value={s.ownerId} onChange={(e) => set('ownerId', e.target.value)}>
              {user.role !== 'TEAM_LEAD' && <option value="">Unassigned</option>}
              {assignable.data?.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} · {ROLE_LABEL[u.role]}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Address" className="sm:col-span-2">
          <Input value={s.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
        <Field label="Important notes" className="sm:col-span-2">
          <Textarea rows={3} value={s.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
      <DialogFooter>
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {isEdit ? 'Save changes' : 'Add customer'}
        </Button>
      </DialogFooter>
    </form>
  );
}

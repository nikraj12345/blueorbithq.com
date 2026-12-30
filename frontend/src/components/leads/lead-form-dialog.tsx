'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import {
  LEAD_SOURCE,
  LEAD_SOURCES,
  MANUAL_SOURCES,
  PROPERTY_TYPE,
  REQUIREMENT,
  ROLE_LABEL,
  TEMPERATURE,
} from '@/lib/constants';
import { formatINR, fromDateTimeLocal, toDateTimeLocal } from '@/lib/format';
import { can } from '@/lib/permissions';
import { qk, useAssignable } from '@/lib/queries';
import type { DuplicateInfo, LeadDetail, LeadSource } from '@/lib/types';

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
  z.number({ message: 'Enter a number' }).int().min(0).max(2_000_000_000).optional(),
);

const schema = z
  .object({
    name: z.string().trim().min(2, 'Enter the full name').max(120),
    phone: z.string().trim().min(6, 'Enter a valid phone number'),
    alternatePhone: z.string().trim().optional(),
    email: z.union([z.literal(''), z.string().trim().email('Enter a valid email')]).optional(),
    source: z.string().min(1, 'Select a source'),
    requirement: z.string().optional(),
    propertyType: z.string().optional(),
    configuration: z.string().trim().max(60).optional(),
    budgetMin: optionalNumber,
    budgetMax: optionalNumber,
    city: z.string().trim().max(80).optional(),
    location: z.string().trim().max(160).optional(),
    temperature: z.string().optional(),
    ownerId: z.string().optional(),
    nextFollowUpAt: z.string().optional(),
    notes: z.string().trim().max(5000).optional(),
  })
  .refine((v) => v.budgetMin === undefined || v.budgetMax === undefined || v.budgetMin <= v.budgetMax, {
    path: ['budgetMax'],
    message: 'Max budget must be more than min budget',
  });
type FormValues = z.input<typeof schema>;
type Parsed = z.output<typeof schema>;

const blankToUndefined = <T extends Record<string, unknown>>(o: T) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === '' ? undefined : v])) as T;

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  lead?: LeadDetail;
}

export function LeadFormDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        size="lg"
        title={props.lead ? 'Edit lead' : 'Add lead'}
        description={
          props.lead
            ? undefined
            : 'Meta ad leads arrive automatically. Use this for walk-ins, referrals and calls.'
        }
      >
        {/* Content unmounts on close, so the form starts fresh each time. */}
        <LeadForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function LeadForm({ onOpenChange, lead }: Props) {
  const user = useUser();
  const router = useRouter();
  const qc = useQueryClient();
  const isEdit = !!lead;
  const canPickOwner = !isEdit && can.assignLeads(user.role);
  const assignable = useAssignable(canPickOwner);
  const [duplicate, setDuplicate] = useState<DuplicateInfo | null>(null);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<FormValues, unknown, Parsed>({
    resolver: zodResolver(schema),
    defaultValues: lead
      ? {
          name: lead.name,
          phone: lead.phone,
          alternatePhone: lead.alternatePhone ?? '',
          email: lead.email ?? '',
          source: lead.source,
          requirement: lead.requirement ?? '',
          propertyType: lead.propertyType ?? '',
          configuration: lead.configuration ?? '',
          budgetMin: lead.budgetMin ?? '',
          budgetMax: lead.budgetMax ?? '',
          city: lead.city ?? '',
          location: lead.location ?? '',
          temperature: lead.temperature ?? '',
        }
      : { source: 'WALK_IN', requirement: 'BUY', ownerId: user.role === 'TEAM_LEAD' ? user.id : '' },
  });

  const checkDuplicate = async (phone: string) => {
    if (isEdit || phone.replace(/\D/g, '').length < 10) return setDuplicate(null);
    try {
      const res = await api<{ duplicate: DuplicateInfo | null }>('/leads/check-duplicate', {
        query: { phone },
      });
      setDuplicate(res.duplicate);
    } catch {
      setDuplicate(null);
    }
  };

  const mutation = useMutation({
    mutationFn: (v: Parsed) => {
      const body = blankToUndefined({
        ...v,
        nextFollowUpAt: v.nextFollowUpAt ? fromDateTimeLocal(v.nextFollowUpAt) : undefined,
      });
      if (isEdit) {
        // Owner, notes and follow-up have their own endpoints on an existing lead.
        const patch: Partial<typeof body> = { ...body };
        delete patch.ownerId;
        delete patch.notes;
        delete patch.nextFollowUpAt;
        // Explicitly clear optional fields the user emptied.
        const cleared = Object.fromEntries(
          (
            [
              'alternatePhone',
              'email',
              'requirement',
              'propertyType',
              'configuration',
              'city',
              'location',
              'temperature',
            ] as const
          )
            .filter((k) => v[k] === '' && lead?.[k])
            .map((k) => [k, null]),
        );
        if (v.budgetMin === undefined && lead.budgetMin != null) cleared.budgetMin = null;
        if (v.budgetMax === undefined && lead.budgetMax != null) cleared.budgetMax = null;
        return api<LeadDetail>(`/leads/${lead.id}`, { method: 'PATCH', body: { ...patch, ...cleared } });
      }
      return api<LeadDetail>('/leads', { method: 'POST', body });
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: qk.leads });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      qc.setQueryData(qk.lead(saved.id), saved);
      toast.success(isEdit ? 'Lead updated' : 'Lead added');
      onOpenChange(false);
      if (!isEdit) router.push(`/leads/${saved.id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'DUPLICATE_LEAD')
        setDuplicate(err.details as DuplicateInfo);
      toast.error(errorMessage(err));
    },
  });

  const budgetMin = useWatch({ control, name: 'budgetMin' });
  const budgetMax = useWatch({ control, name: 'budgetMax' });
  const sourceOptions: LeadSource[] = isEdit ? LEAD_SOURCES : MANUAL_SOURCES;

  return (
    <form onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
      {duplicate && (
        <div className="mb-5 flex gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <div>
            This number is already a lead{duplicate.name ? ` (${duplicate.name})` : ''}, owned by{' '}
            <b>{duplicate.ownerName}</b>.{' '}
            {duplicate.visible && duplicate.id ? (
              <Link
                href={`/leads/${duplicate.id}`}
                className="font-medium underline"
                onClick={() => onOpenChange(false)}
              >
                Open existing lead
              </Link>
            ) : (
              'Ask your team lead to transfer it to you.'
            )}
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" required error={errors.name?.message}>
          <Input autoFocus {...register('name')} />
        </Field>
        <Field label="Phone" required error={errors.phone?.message} hint="Any format, e.g. 98765 43210">
          <Input
            inputMode="tel"
            {...register('phone', { onBlur: (e) => void checkDuplicate(e.target.value) })}
          />
        </Field>
        <Field label="Alternate phone" error={errors.alternatePhone?.message}>
          <Input inputMode="tel" {...register('alternatePhone')} />
        </Field>
        <Field label="Email" error={errors.email?.message}>
          <Input type="email" {...register('email')} />
        </Field>
        <Field label="Source" required error={errors.source?.message}>
          <Select {...register('source')}>
            {sourceOptions.map((s) => (
              <option key={s} value={s}>
                {LEAD_SOURCE[s].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Temperature">
          <Select {...register('temperature')}>
            <option value="">Not set</option>
            {Object.entries(TEMPERATURE).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <h4 className="mt-6 mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">Requirement</h4>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Looking to">
          <Select {...register('requirement')}>
            <option value="">—</option>
            {Object.entries(REQUIREMENT).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Property type">
          <Select {...register('propertyType')}>
            <option value="">—</option>
            {Object.entries(PROPERTY_TYPE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Configuration">
          <Input placeholder="e.g. 8 warehouse associates, Gurugram" {...register('configuration')} />
        </Field>
        <Field
          label="Budget from (₹)"
          error={errors.budgetMin?.message}
          hint={budgetMin ? formatINR(Number(budgetMin)) : undefined}
        >
          <Input type="number" inputMode="numeric" min={0} placeholder="5000000" {...register('budgetMin')} />
        </Field>
        <Field
          label="Budget up to (₹)"
          error={errors.budgetMax?.message}
          hint={budgetMax ? formatINR(Number(budgetMax)) : undefined}
        >
          <Input type="number" inputMode="numeric" min={0} placeholder="7500000" {...register('budgetMax')} />
        </Field>
        <Field label="City">
          <Input placeholder="Noida" {...register('city')} />
        </Field>
        <Field label="Preferred locality" className="sm:col-span-3">
          <Input placeholder="e.g. Sector 150, Greater Noida West" {...register('location')} />
        </Field>
      </div>

      {!isEdit && (
        <>
          <h4 className="mt-6 mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Follow-up
          </h4>
          <div className="grid gap-4 sm:grid-cols-2">
            {canPickOwner && (
              <Field label="Assign to">
                <Select {...register('ownerId')}>
                  {user.role !== 'TEAM_LEAD' && <option value="">Unassigned</option>}
                  {assignable.data?.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {ROLE_LABEL[u.role]}
                      {u.manager && u.role === 'SALES' ? ` (${u.manager.name})` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Next follow-up">
              <Input
                type="datetime-local"
                min={toDateTimeLocal(new Date())}
                {...register('nextFollowUpAt')}
              />
            </Field>
            <Field label="Notes" className="sm:col-span-2">
              <Textarea
                rows={3}
                placeholder="What did they ask for? Any preferences?"
                {...register('notes')}
              />
            </Field>
          </div>
        </>
      )}

      <DialogFooter>
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {isEdit ? 'Save changes' : 'Add lead'}
        </Button>
      </DialogFooter>
    </form>
  );
}

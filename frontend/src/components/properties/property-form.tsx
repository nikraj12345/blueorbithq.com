'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import {
  FURNISHING,
  LISTING_TYPE,
  PROPERTY_FEATURES,
  PROPERTY_STATUS,
  PROPERTY_TYPE,
  ROLE_LABEL,
} from '@/lib/constants';
import { formatINR, formatINRFull } from '@/lib/format';
import { can } from '@/lib/permissions';
import { qk, useAssignable } from '@/lib/queries';
import type { PropertyDetail } from '@/lib/types';
import { cn } from '@/lib/utils';

type S = Record<
  | 'title'
  | 'description'
  | 'listingType'
  | 'propertyType'
  | 'status'
  | 'price'
  | 'securityDeposit'
  | 'maintenance'
  | 'bhk'
  | 'carpetAreaSqft'
  | 'builtUpAreaSqft'
  | 'floor'
  | 'totalFloors'
  | 'facing'
  | 'furnishing'
  | 'parking'
  | 'projectName'
  | 'address'
  | 'locality'
  | 'city'
  | 'pincode'
  | 'reraNumber'
  | 'ownerName'
  | 'ownerPhone'
  | 'ownerEmail'
  | 'assignedToId',
  string
> & { features: string[]; isPublished: boolean; isFeatured: boolean };

const NUMERIC = [
  'price',
  'securityDeposit',
  'maintenance',
  'bhk',
  'carpetAreaSqft',
  'builtUpAreaSqft',
  'floor',
  'totalFloors',
  'parking',
] as const;

function initial(p?: PropertyDetail): S {
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  return {
    title: s(p?.title),
    description: s(p?.description),
    listingType: p?.listingType ?? 'SALE',
    propertyType: p?.propertyType ?? 'APARTMENT',
    status: p?.status ?? 'AVAILABLE',
    price: s(p?.price),
    securityDeposit: s(p?.securityDeposit),
    maintenance: s(p?.maintenance),
    bhk: s(p?.bhk),
    carpetAreaSqft: s(p?.carpetAreaSqft),
    builtUpAreaSqft: s(p?.builtUpAreaSqft),
    floor: s(p?.floor),
    totalFloors: s(p?.totalFloors),
    facing: s(p?.facing),
    furnishing: s(p?.furnishing),
    parking: s(p?.parking),
    projectName: s(p?.projectName),
    address: s(p?.address),
    locality: s(p?.locality),
    city: s(p?.city),
    pincode: s(p?.pincode),
    reraNumber: s(p?.reraNumber),
    ownerName: s(p?.ownerName),
    ownerPhone: s(p?.ownerPhone),
    ownerEmail: s(p?.ownerEmail),
    assignedToId: s(p?.assignedToId),
    features: p?.features ?? [],
    isPublished: p?.isPublished ?? false,
    isFeatured: p?.isFeatured ?? false,
  };
}

export function PropertyForm({ property }: { property?: PropertyDetail }) {
  const user = useUser();
  const router = useRouter();
  const qc = useQueryClient();
  const isEdit = !!property;
  const [s, setS] = useState<S>(() => initial(property));
  const [error, setError] = useState<string | null>(null);
  const canAssign = can.assignLeads(user.role);
  const canPublish = can.publishProperties(user.role);
  const assignable = useAssignable(canAssign);
  const set = <K extends keyof S>(k: K, v: S[K]) => setS((p) => ({ ...p, [k]: v }));
  const isRent = s.listingType === 'RENT';
  const isResidential = ['APARTMENT', 'INDEPENDENT_HOUSE', 'VILLA'].includes(s.propertyType);

  const mutation = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { ...s };
      for (const k of NUMERIC) body[k] = s[k].trim() === '' ? (isEdit ? null : undefined) : Number(s[k]);
      for (const k of [
        'description',
        'facing',
        'furnishing',
        'projectName',
        'address',
        'pincode',
        'reraNumber',
        'ownerEmail',
      ] as const) {
        body[k] = s[k].trim() === '' ? (isEdit ? null : undefined) : s[k].trim();
      }
      body.price = Number(s.price);
      if (!canAssign) delete body.assignedToId;
      else body.assignedToId = s.assignedToId || (isEdit ? null : undefined);
      if (!canPublish) {
        delete body.isPublished;
        delete body.isFeatured;
      }
      return isEdit
        ? api<PropertyDetail>(`/properties/${property.id}`, { method: 'PATCH', body })
        : api<PropertyDetail>('/properties', { method: 'POST', body });
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: qk.properties });
      qc.invalidateQueries({ queryKey: qk.dashboard });
      qc.setQueryData(qk.property(saved.id), saved);
      toast.success(isEdit ? 'Mandate updated' : `Mandate ${saved.code} added`);
      router.push(`/properties/${saved.id}`);
    },
    onError: (err) => {
      setError(errorMessage(err));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        mutation.mutate();
      }}
      className="space-y-5"
    >
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <Card>
        <CardHeader title="Basics" />
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Title" required className="sm:col-span-2 lg:col-span-4">
            <Input
              value={s.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder="[Staffing] Warehouse Associate — 25 openings · Gurugram"
              required
            />
          </Field>
          <Field label="Listing" required>
            <Select value={s.listingType} onChange={(e) => set('listingType', e.target.value)}>
              {Object.entries(LISTING_TYPE).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Mandate category" required>
            <Select value={s.propertyType} onChange={(e) => set('propertyType', e.target.value)}>
              {Object.entries(PROPERTY_TYPE).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={s.status} onChange={(e) => set('status', e.target.value)}>
              {Object.entries(PROPERTY_STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Client account">
            <Input value={s.projectName} onChange={(e) => set('projectName', e.target.value)} />
          </Field>
          <Field label="Description" className="sm:col-span-2 lg:col-span-4">
            <Textarea rows={3} value={s.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Commercial terms" />
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Field
            label={isRent ? 'Bill rate / month (₹)' : 'CTC band anchor (₹)'}
            required
            hint={
              s.price
                ? isRent
                  ? `${formatINRFull(Number(s.price))}/month`
                  : formatINR(Number(s.price))
                : undefined
            }
          >
            <Input
              type="number"
              min={1}
              value={s.price}
              onChange={(e) => set('price', e.target.value)}
              required
            />
          </Field>
          {isRent && (
            <Field
              label="Security deposit (₹)"
              hint={s.securityDeposit ? formatINRFull(Number(s.securityDeposit)) : undefined}
            >
              <Input
                type="number"
                min={0}
                value={s.securityDeposit}
                onChange={(e) => set('securityDeposit', e.target.value)}
              />
            </Field>
          )}
          <Field label="Maintenance (₹/month)">
            <Input
              type="number"
              min={0}
              value={s.maintenance}
              onChange={(e) => set('maintenance', e.target.value)}
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Specifications" />
        <CardContent className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {isResidential && (
            <Field label="Openings (≤5 for filter)">
              <Input
                type="number"
                min={0}
                max={20}
                value={s.bhk}
                onChange={(e) => set('bhk', e.target.value)}
              />
            </Field>
          )}
          <Field label="Carpet area (sq ft)">
            <Input
              type="number"
              min={1}
              value={s.carpetAreaSqft}
              onChange={(e) => set('carpetAreaSqft', e.target.value)}
            />
          </Field>
          <Field label="Built-up area (sq ft)">
            <Input
              type="number"
              min={1}
              value={s.builtUpAreaSqft}
              onChange={(e) => set('builtUpAreaSqft', e.target.value)}
            />
          </Field>
          {s.propertyType !== 'PLOT' && (
            <>
              <Field label="Floor">
                <Input type="number" value={s.floor} onChange={(e) => set('floor', e.target.value)} />
              </Field>
              <Field label="Total floors">
                <Input
                  type="number"
                  min={0}
                  value={s.totalFloors}
                  onChange={(e) => set('totalFloors', e.target.value)}
                />
              </Field>
              <Field label="Furnishing">
                <Select value={s.furnishing} onChange={(e) => set('furnishing', e.target.value)}>
                  <option value="">—</option>
                  {Object.entries(FURNISHING).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Parking">
                <Input
                  type="number"
                  min={0}
                  value={s.parking}
                  onChange={(e) => set('parking', e.target.value)}
                />
              </Field>
            </>
          )}
          <Field label="Facing">
            <Select value={s.facing} onChange={(e) => set('facing', e.target.value)}>
              <option value="">—</option>
              {['East', 'West', 'North', 'South', 'North-East', 'North-West', 'South-East', 'South-West'].map(
                (f) => (
                  <option key={f}>{f}</option>
                ),
              )}
            </Select>
          </Field>
          <Field label="Features & amenities" className="sm:col-span-3 lg:col-span-4">
            <div className="flex flex-wrap gap-1.5">
              {PROPERTY_FEATURES.map((f) => {
                const on = s.features.includes(f);
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() =>
                      set('features', on ? s.features.filter((x) => x !== f) : [...s.features, f])
                    }
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      on
                        ? 'border-brand-300 bg-brand-50 text-brand-800'
                        : 'border-slate-200 text-slate-600 hover:border-slate-300',
                    )}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Location" />
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Locality" required>
            <Input
              value={s.locality}
              onChange={(e) => set('locality', e.target.value)}
              placeholder="Sector 150"
              required
            />
          </Field>
          <Field label="City" required>
            <Input
              value={s.city}
              onChange={(e) => set('city', e.target.value)}
              placeholder="Noida"
              required
            />
          </Field>
          <Field label="Pincode">
            <Input
              inputMode="numeric"
              maxLength={6}
              value={s.pincode}
              onChange={(e) => set('pincode', e.target.value)}
            />
          </Field>
          <Field label="Mandate reference">
            <Input value={s.reraNumber} onChange={(e) => set('reraNumber', e.target.value)} />
          </Field>
          <Field label="Full address" className="sm:col-span-2 lg:col-span-4">
            <Input value={s.address} onChange={(e) => set('address', e.target.value)} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Owner" description="Visible to sales and management only" />
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Field label="Owner name" required>
            <Input value={s.ownerName} onChange={(e) => set('ownerName', e.target.value)} required />
          </Field>
          <Field label="Owner phone" required>
            <Input
              inputMode="tel"
              value={s.ownerPhone}
              onChange={(e) => set('ownerPhone', e.target.value)}
              required
            />
          </Field>
          <Field label="Owner email">
            <Input type="email" value={s.ownerEmail} onChange={(e) => set('ownerEmail', e.target.value)} />
          </Field>
        </CardContent>
      </Card>

      {(canAssign || canPublish) && (
        <Card>
          <CardHeader title="Assignment & website" />
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {canAssign && (
              <Field label="Assigned to">
                <Select value={s.assignedToId} onChange={(e) => set('assignedToId', e.target.value)}>
                  <option value="">Not assigned</option>
                  {assignable.data?.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {ROLE_LABEL[u.role]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {canPublish && (
              <div className="flex flex-col justify-end gap-2 pb-1">
                <Checkbox
                  checked={s.isPublished}
                  onChange={(e) => set('isPublished', e.target.checked)}
                  label="Show on public website (Phase 6)"
                />
                <Checkbox
                  checked={s.isFeatured}
                  onChange={(e) => set('isFeatured', e.target.checked)}
                  label="Featured mandate"
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-slate-200 bg-slate-50/90 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <Button variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {isEdit ? 'Save changes' : 'Add mandate'}
        </Button>
      </div>
    </form>
  );
}

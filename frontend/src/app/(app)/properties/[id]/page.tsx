'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  Globe,
  MapPin,
  Pencil,
  Phone,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, InfoRow } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { FURNISHING, LISTING_TYPE, PROPERTY_STATUS, PROPERTY_TYPE } from '@/lib/constants';
import { formatDate, formatDateTime, formatINR, formatINRFull, formatPhone, formatPrice } from '@/lib/format';
import { can } from '@/lib/permissions';
import { qk, useProperty } from '@/lib/queries';

export default function PropertyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const user = useUser();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: p, isLoading } = useProperty(id);

  const remove = useMutation({
    mutationFn: () => api(`/properties/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.properties });
      toast.success('Property deleted');
      router.replace('/properties');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (!p) {
    return (
      <Card>
        <EmptyState icon={Building2} title="Property not found" />
      </Card>
    );
  }

  const status = PROPERTY_STATUS[p.status];
  const perSqft =
    p.listingType === 'SALE' && p.carpetAreaSqft ? Math.round(p.price / p.carpetAreaSqft) : null;

  return (
    <div className="space-y-5">
      <Link
        href="/properties"
        className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="size-4" /> Properties
      </Link>

      <Card className="overflow-hidden">
        <div className="from-brand-900 to-brand-700 bg-gradient-to-br px-6 py-6 text-white sm:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-xs">{p.code}</span>
                <span className="text-brand-900 rounded-md bg-white px-2 py-0.5 text-xs font-semibold">
                  {LISTING_TYPE[p.listingType]}
                </span>
                <Badge tone={status.tone}>{status.label}</Badge>
                {p.isFeatured && (
                  <span className="bg-gold-400 text-brand-950 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold">
                    <Star className="size-3 fill-current" /> Featured
                  </span>
                )}
                {p.isPublished && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-xs">
                    <Globe className="size-3" /> On website
                  </span>
                )}
              </div>
              <h1 className="text-xl font-semibold sm:text-2xl">{p.title}</h1>
              <p className="text-brand-200 mt-1 flex items-center gap-1.5 text-sm">
                <MapPin className="size-4" /> {[p.projectName, p.locality, p.city].filter(Boolean).join(', ')}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-gold-300 text-3xl font-semibold">{formatPrice(p.price, p.listingType)}</p>
              {perSqft && (
                <p className="text-brand-200 text-sm">₹{perSqft.toLocaleString('en-IN')} / sq ft</p>
              )}
              {p.listingType === 'SALE' && <p className="text-brand-300 text-xs">{formatINRFull(p.price)}</p>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 sm:px-8">
          <p className="text-sm text-slate-500">
            {p.interestedLeads > 0 ? (
              <>
                <b className="text-slate-800">{p.interestedLeads}</b> lead(s) interested
              </>
            ) : (
              'No leads linked yet'
            )}
            {' · '}Added {formatDate(p.createdAt)}
            {p.createdBy && ` by ${p.createdBy.name}`}
          </p>
          <div className="flex gap-2">
            {p.canEdit && (
              <Link href={`/properties/${p.id}/edit`} className={buttonVariants({ variant: 'secondary' })}>
                <Pencil /> Edit
              </Link>
            )}
            {can.deleteRecords(user.role) && (
              <Button
                variant="danger-ghost"
                loading={remove.isPending}
                onClick={() => window.confirm(`Delete ${p.code}?`) && remove.mutate()}
              >
                <Trash2 /> Delete
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Key facts" />
            <CardContent>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  ['Type', PROPERTY_TYPE[p.propertyType]],
                  ['BHK', p.bhk ? `${p.bhk} BHK` : '—'],
                  [
                    'Carpet area',
                    p.carpetAreaSqft ? `${p.carpetAreaSqft.toLocaleString('en-IN')} sq ft` : '—',
                  ],
                  [
                    'Built-up area',
                    p.builtUpAreaSqft ? `${p.builtUpAreaSqft.toLocaleString('en-IN')} sq ft` : '—',
                  ],
                  [
                    'Floor',
                    p.floor != null ? `${p.floor}${p.totalFloors ? ` of ${p.totalFloors}` : ''}` : '—',
                  ],
                  ['Facing', p.facing ?? '—'],
                  ['Furnishing', p.furnishing ? FURNISHING[p.furnishing] : '—'],
                  ['Parking', p.parking != null ? String(p.parking) : '—'],
                  ...(p.listingType === 'RENT' ? [['Deposit', formatINRFull(p.securityDeposit)]] : []),
                  ['Maintenance', p.maintenance ? `${formatINRFull(p.maintenance)}/mo` : '—'],
                  ['RERA', p.reraNumber ?? '—'],
                  ['Pincode', p.pincode ?? '—'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-slate-50 px-3 py-2.5">
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="mt-0.5 text-sm font-medium text-slate-900">{value}</dd>
                  </div>
                ))}
              </dl>
              {p.description && (
                <p className="mt-5 text-sm leading-relaxed whitespace-pre-line text-slate-700">
                  {p.description}
                </p>
              )}
              {p.features.length > 0 && (
                <div className="mt-5">
                  <p className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                    Features & amenities
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {p.features.map((f) => (
                      <Badge key={f} tone="blue">
                        {f}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Price history" description="Recorded automatically on every price change" />
            <ul className="divide-y divide-slate-100">
              {p.priceHistory.map((h) => {
                const up = h.oldPrice != null && h.newPrice > h.oldPrice;
                const down = h.oldPrice != null && h.newPrice < h.oldPrice;
                return (
                  <li key={h.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <span className="w-40 shrink-0 text-slate-500">{formatDateTime(h.createdAt)}</span>
                    <span className="flex-1">
                      {h.oldPrice == null ? (
                        <>
                          Listed at <b>{formatINR(h.newPrice)}</b>
                        </>
                      ) : (
                        <>
                          {formatINR(h.oldPrice)} → <b>{formatINR(h.newPrice)}</b>
                        </>
                      )}
                    </span>
                    {up && <TrendingUp className="size-4 text-emerald-600" />}
                    {down && <TrendingDown className="size-4 text-red-600" />}
                    <span className="text-xs text-slate-500">{h.changedBy?.name}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Owner" />
            <CardContent className="py-2">
              <dl className="divide-y divide-slate-100">
                <InfoRow label="Name">{p.ownerName}</InfoRow>
                <InfoRow label="Phone">{formatPhone(p.ownerPhone)}</InfoRow>
                <InfoRow label="Email">{p.ownerEmail ?? '—'}</InfoRow>
              </dl>
              {user.role !== 'ACCOUNTS' && (
                <a
                  href={`tel:${p.ownerPhone}`}
                  className={buttonVariants({ variant: 'secondary', className: 'mt-2 mb-3 w-full' })}
                >
                  <Phone /> Call owner
                </a>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="Location" />
            <CardContent className="py-2">
              <dl className="divide-y divide-slate-100">
                <InfoRow label="Project">{p.projectName ?? '—'}</InfoRow>
                <InfoRow label="Locality">{p.locality}</InfoRow>
                <InfoRow label="City">{p.city}</InfoRow>
                <InfoRow label="Address">{p.address ?? '—'}</InfoRow>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="Assignment" />
            <CardContent className="py-2">
              <dl className="divide-y divide-slate-100">
                <InfoRow label="Assigned to">{p.assignedTo?.name ?? 'Not assigned'}</InfoRow>
                <InfoRow label="Last updated">{formatDateTime(p.updatedAt)}</InfoRow>
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

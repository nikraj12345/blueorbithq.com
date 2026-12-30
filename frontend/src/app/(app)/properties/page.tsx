'use client';

import { BedDouble, Building2, MapPin, Plus, Ruler, Search, Star, X } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { PropertyMap } from '@/components/properties/property-map';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/form-controls';
import { EmptyState, Pagination, SegmentedTabs, Skeleton } from '@/components/ui/misc';
import { useUser } from '@/lib/auth';
import { LISTING_TYPE, PROPERTY_STATUS, PROPERTY_TYPE } from '@/lib/constants';
import { CRM_NOUN } from '@/lib/brand';
import { formatPrice } from '@/lib/format';
import { can } from '@/lib/permissions';
import { useCities, useProperties } from '@/lib/queries';
import type { Property, PropertyStatus } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';
import { useUrlState } from '@/lib/use-url-state';
import { cn } from '@/lib/utils';

const KEYS = ['q', 'listingType', 'propertyType', 'status', 'city', 'bhk', 'sort', 'page'] as const;

export default function PropertiesPage() {
  return (
    <Suspense>
      <PropertiesScreen />
    </Suspense>
  );
}

function PropertiesScreen() {
  const user = useUser();
  const [state, setState] = useUrlState(KEYS);
  const [search, setSearch] = useState(state.q);
  const debounced = useDebounced(search);
  const cities = useCities();
  const [view, setView] = useState<'map' | 'list'>('map');

  useEffect(() => {
    if (debounced !== state.q) setState({ q: debounced });
  }, [debounced, state.q, setState]);

  const { data, isLoading, isFetching } = useProperties({
    q: state.q || undefined,
    listingType: state.listingType || undefined,
    propertyType: state.propertyType || undefined,
    status: state.status || undefined,
    city: state.city || undefined,
    bhk: state.bhk || undefined,
    sort: state.sort || undefined,
    page: Number(state.page) || 1,
    pageSize: view === 'map' ? 100 : 24,
  });

  const hasFilters = !!(state.q || state.propertyType || state.status || state.city || state.bhk);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={view}
          onChange={setView}
          items={[
            { value: 'map', label: 'Map' },
            { value: 'list', label: 'List' },
          ]}
        />
        {can.createProperties(user.role) && (
          <Link href="/properties/new" className={buttonVariants()}>
            <Plus /> Add mandate
          </Link>
        )}
      </div>

      <Card className="mb-5 space-y-3 p-4">
        <SegmentedTabs
          value={state.listingType || 'ALL'}
          onChange={(v) => setState({ listingType: v === 'ALL' ? null : v })}
          items={[
            { value: 'ALL', label: 'All' },
            { value: 'SALE', label: LISTING_TYPE.SALE },
            { value: 'RENT', label: LISTING_TYPE.RENT },
          ]}
        />
        <div className="flex flex-col gap-2 2xl:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search role, client, city, contact or code (EP-00012)…"
              className="pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Select
              value={state.propertyType}
              onChange={(e) => setState({ propertyType: e.target.value })}
              className="sm:w-44"
            >
              <option value="">All types</option>
              {Object.entries(PROPERTY_TYPE).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
            <Select
              value={state.status}
              onChange={(e) => setState({ status: e.target.value })}
              className="sm:w-36"
            >
              <option value="">Any status</option>
              {Object.entries(PROPERTY_STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </Select>
            <Select
              value={state.city}
              onChange={(e) => setState({ city: e.target.value })}
              className="sm:w-44"
            >
              <option value="">All cities</option>
              {cities.data?.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
            <Select value={state.bhk} onChange={(e) => setState({ bhk: e.target.value })} className="sm:w-28">
              <option value="">Any headcount</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} opening{n > 1 ? 's' : ''}
                </option>
              ))}
            </Select>
            <Select
              value={state.sort}
              onChange={(e) => setState({ sort: e.target.value })}
              className="sm:w-40"
            >
              <option value="">Newest first</option>
              <option value="priceAsc">Price: low to high</option>
              <option value="priceDesc">Price: high to low</option>
            </Select>
            {hasFilters && (
              <button
                className={buttonVariants({ variant: 'ghost' })}
                onClick={() => {
                  setSearch('');
                  setState({ q: null, propertyType: null, status: null, city: null, bhk: null });
                }}
              >
                <X /> Clear
              </button>
            )}
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-xl" />
          ))}
        </div>
      ) : !data || data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Building2}
            title={`No ${CRM_NOUN.mandates.toLowerCase()} found`}
            description="Try different filters, or add a new mandate."
          />
        </Card>
      ) : view === 'map' ? (
        <>
          <PropertyMap items={data.items} />
          {data.total > data.items.length && (
            <p className="mt-3 text-xs text-slate-500">
              Showing {data.items.length} of {data.total} mandates. Use filters or List view for the rest.
            </p>
          )}
        </>
      ) : (
        <>
          <div
            className={cn(
              'grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4',
              isFetching && 'opacity-60',
            )}
          >
            {data.items.map((p) => (
              <PropertyCard key={p.id} p={p} />
            ))}
          </div>
          <Card className="mt-5">
            <Pagination
              page={data.page}
              totalPages={data.totalPages}
              total={data.total}
              pageSize={data.pageSize}
              onPage={(p) => setState({ page: p }, { resetPage: false })}
            />
          </Card>
        </>
      )}
    </>
  );
}

const coverGradients = [
  'from-brand-800 to-brand-600',
  'from-brand-900 to-brand-700',
  'from-gold-700 to-gold-500',
  'from-slate-700 to-slate-500',
];

function PropertyCard({ p }: { p: Property }) {
  const status = PROPERTY_STATUS[p.status as PropertyStatus];
  return (
    <Link href={`/properties/${p.id}`} className="group">
      <Card className="group-hover:shadow-pop h-full overflow-hidden transition-shadow">
        <div
          className={cn('relative h-32 bg-gradient-to-br', coverGradients[p.number % coverGradients.length])}
        >
          <Building2 className="absolute right-4 bottom-3 size-16 text-white/15" />
          <div className="absolute top-3 left-3 flex gap-1.5">
            <span className="text-brand-900 rounded-md bg-white/95 px-2 py-0.5 text-xs font-semibold">
              {p.listingType === 'RENT' ? LISTING_TYPE.RENT : LISTING_TYPE.SALE}
            </span>
            {p.isFeatured && (
              <span className="bg-gold-400 text-brand-950 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold">
                <Star className="size-3 fill-current" /> Featured
              </span>
            )}
          </div>
          <span className="absolute bottom-3 left-3 font-mono text-[11px] font-medium text-white/80">
            {p.code}
          </span>
        </div>
        <div className="space-y-2.5 p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-lg font-semibold text-slate-900">{formatPrice(p.price, p.listingType)}</p>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <p className="line-clamp-1 text-sm font-medium text-slate-800">{p.title}</p>
          <p className="flex items-center gap-1 text-xs text-slate-500">
            <MapPin className="size-3.5" /> {p.locality}, {p.city}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
            {p.bhk ? (
              <span className="inline-flex items-center gap-1">
                <BedDouble className="size-3.5 text-slate-400" /> {p.bhk} BHK
              </span>
            ) : (
              <span>{PROPERTY_TYPE[p.propertyType]}</span>
            )}
            {p.carpetAreaSqft && (
              <span className="inline-flex items-center gap-1">
                <Ruler className="size-3.5 text-slate-400" /> {p.carpetAreaSqft.toLocaleString('en-IN')} sq ft
              </span>
            )}
            {p.assignedTo && <span className="ml-auto text-slate-500">{p.assignedTo.name}</span>}
          </div>
        </div>
      </Card>
    </Link>
  );
}

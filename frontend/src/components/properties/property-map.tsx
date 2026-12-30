'use client';

import Link from 'next/link';
import { useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { PROPERTY_STATUS, PROPERTY_TYPE } from '@/lib/constants';
import { formatPrice } from '@/lib/format';
import type { Property, PropertyStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const TILE: Record<PropertyStatus, string> = {
  AVAILABLE: 'bg-[#E8F7EE] text-[#16A34A]',
  BOOKED: 'bg-[#FEF3E0] text-[#D97706]',
  SOLD: 'bg-[#1A2C63] text-white',
  RENTED: 'bg-[#1A2C63] text-white',
  ON_HOLD: 'bg-[#EDF0F7] text-[#94A3B8]',
  INACTIVE: 'bg-[#EDF0F7] text-[#94A3B8]',
};

const LEGEND: { status: PropertyStatus; dot: string; chip: string }[] = [
  { status: 'AVAILABLE', dot: 'bg-[#16A34A]', chip: 'bg-[#E8F7EE]' },
  { status: 'BOOKED', dot: 'bg-[#D97706]', chip: 'bg-[#FEF3E0]' },
  { status: 'SOLD', dot: 'bg-[#1A2C63]', chip: 'bg-[#EDF0F7]' },
  { status: 'ON_HOLD', dot: 'bg-[#64748B]', chip: 'bg-[#F5F6FA]' },
];

const projectOf = (p: Property) => p.projectName || p.locality;

/** Reference "site plan" view: project pills, status tiles and a detail panel. */
export function PropertyMap({ items }: { items: Property[] }) {
  const projects = [...new Set(items.map(projectOf))].sort();
  const [project, setProject] = useState('');
  const [selectedId, setSelectedId] = useState('');

  const active = projects.includes(project) ? project : projects[0];
  const units = items.filter((p) => projectOf(p) === active).sort((a, b) => a.number - b.number);
  const selected = units.find((p) => p.id === selectedId) ?? units[0];
  if (!selected) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {projects.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setProject(name)}
            className={cn(
              'rounded-full border px-4 py-2 text-[12.5px] font-semibold transition-colors',
              name === active
                ? 'border-brand-900 bg-brand-900 text-white'
                : 'border-slate-200 bg-white text-slate-500 hover:text-slate-900',
            )}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="p-6">
          <h3 className="text-base font-semibold">Site plan · {active}</h3>
          <p className="text-xs text-slate-500">{units.length} units</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {LEGEND.map((l) => (
              <span
                key={l.status}
                className={cn('flex items-center gap-2 rounded-[10px] px-3 py-1.5 text-xs', l.chip)}
              >
                <span className={cn('size-2 rounded-full', l.dot)} />
                {PROPERTY_STATUS[l.status].label}
                <strong>{units.filter((u) => u.status === l.status).length}</strong>
              </span>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2 rounded-[14px] bg-slate-50 p-3.5">
            {units.map((u) => (
              <button
                key={u.id}
                type="button"
                title={u.title}
                aria-pressed={u.id === selected.id}
                onClick={() => setSelectedId(u.id)}
                className={cn(
                  'h-10 truncate rounded-lg px-1 text-[11px] font-semibold',
                  TILE[u.status as PropertyStatus],
                  u.id === selected.id && 'bg-gold-500 text-brand-900 ring-brand-900 ring-2',
                )}
              >
                {u.code}
              </button>
            ))}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="from-brand-700 to-brand-900 flex h-32 items-center justify-center bg-gradient-to-br">
            <span className="border-gold-500 rounded-lg border-2 bg-white/10 px-10 py-6 text-sm font-semibold text-white">
              {selected.code}
            </span>
          </div>
          <div className="space-y-3 p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold">{selected.title}</h3>
                <p className="text-xs text-slate-500">
                  {selected.locality}, {selected.city}
                </p>
              </div>
              <Badge tone={PROPERTY_STATUS[selected.status as PropertyStatus].tone}>
                {PROPERTY_STATUS[selected.status as PropertyStatus].label}
              </Badge>
            </div>
            <dl className="grid grid-cols-2 gap-2">
              {[
                [
                  'Size',
                  selected.carpetAreaSqft ? `${selected.carpetAreaSqft.toLocaleString('en-IN')} sq ft` : '—',
                ],
                ['Facing', selected.facing ?? '—'],
                ['Type', PROPERTY_TYPE[selected.propertyType]],
                ['Total price', formatPrice(selected.price, selected.listingType)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-slate-50 px-3 py-2.5">
                  <dt className="text-[11px] text-slate-500">{k}</dt>
                  <dd className="text-[13px] font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <Link
              href={`/properties/${selected.id}`}
              className={cn(buttonVariants({ variant: 'gold', size: 'lg' }), 'w-full')}
            >
              Open property
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}

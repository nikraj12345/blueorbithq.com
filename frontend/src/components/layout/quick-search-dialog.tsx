'use client';

import { Building2, ClipboardList, Contact, Search } from 'lucide-react';
import { useUser } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { LEAD_SOURCE, LEAD_STATUS, PROPERTY_STATUS } from '@/lib/constants';
import { formatPhone, formatPrice, timeAgo } from '@/lib/format';
import { useCustomers, useLeads, useProperties } from '@/lib/queries';
import { useDebounced } from '@/lib/use-debounce';

export function QuickSearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 200);
  const enabled = open && debounced.length >= 2;

  const user = useUser();
  const leads = useLeads(enabled ? { q: debounced, pageSize: 5 } : { pageSize: 1 }, can.viewLeads(user.role));
  const properties = useProperties(enabled ? { q: debounced, pageSize: 5 } : { pageSize: 1 });
  const customers = useCustomers(enabled ? { q: debounced, pageSize: 4 } : { pageSize: 1 });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const go = (href: string) => {
    onOpenChange(false);
    setQuery('');
    router.push(href);
  };

  const leadItems = enabled ? (leads.data?.items ?? []) : [];
  const propItems = enabled ? (properties.data?.items ?? []) : [];
  const custItems = enabled ? (customers.data?.items ?? []) : [];
  const hasAny = leadItems.length > 0 || propItems.length > 0 || custItems.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Quick Search" className="max-w-[500px]">
        <div className="-mx-6 -mt-5 flex items-center gap-2.5 border-b border-slate-200 px-4 py-3.5">
          <Search className="size-4 shrink-0 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search leads, phone, properties (EP-00012), or customers…"
            className="flex-1 border-none bg-transparent text-[14px] text-slate-900 outline-none placeholder:text-slate-400"
          />
          <kbd className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
            ESC
          </kbd>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2">
          {!enabled ? (
            <div className="px-3.5 py-4 text-[12px] text-slate-400">
              Type at least 2 characters to search leads, properties, or customers…
            </div>
          ) : !hasAny && !leads.isFetching && !properties.isFetching ? (
            <div className="px-3.5 py-6 text-center text-[13px] text-slate-500">
              No results found for “{debounced}”.
            </div>
          ) : (
            <div className="space-y-2">
              {leadItems.length > 0 && (
                <div>
                  <p className="px-3 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Leads
                  </p>
                  {leadItems.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => go(`/leads/${l.id}`)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <ClipboardList className="text-brand-600 size-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-slate-900">{l.name}</div>
                        <div className="truncate text-[11.5px] text-slate-500">
                          {formatPhone(l.phone)} · {LEAD_SOURCE[l.source].short} · {timeAgo(l.createdAt)}
                        </div>
                      </div>
                      <Badge tone={LEAD_STATUS[l.status].tone}>{LEAD_STATUS[l.status].label}</Badge>
                    </button>
                  ))}
                </div>
              )}

              {propItems.length > 0 && (
                <div>
                  <p className="px-3 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Properties
                  </p>
                  {propItems.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => go(`/properties/${p.id}`)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <Building2 className="text-gold-700 size-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-slate-900">
                          {p.code} · {p.title}
                        </div>
                        <div className="truncate text-[11.5px] text-slate-500">
                          {p.locality}, {p.city} · {formatPrice(p.price, p.listingType)}
                        </div>
                      </div>
                      <Badge tone={PROPERTY_STATUS[p.status].tone}>{PROPERTY_STATUS[p.status].label}</Badge>
                    </button>
                  ))}
                </div>
              )}

              {custItems.length > 0 && (
                <div>
                  <p className="px-3 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Customers
                  </p>
                  {custItems.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => go(`/customers/${c.id}`)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <Contact className="size-4 shrink-0 text-emerald-600" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-slate-900">{c.name}</div>
                        <div className="truncate text-[11.5px] text-slate-500">
                          {formatPhone(c.phone)} {c.city ? `· ${c.city}` : ''}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

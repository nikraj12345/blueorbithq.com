'use client';

import { Check, Search } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/form-controls';
import { Avatar } from '@/components/ui/misc';
import { ROLE_LABEL } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { Person } from './chat-api';

export function PeoplePicker({
  people,
  selected,
  onPick,
}: {
  people: Person[];
  selected?: string[];
  onPick: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const shown = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <Input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search people"
          className="pl-9"
        />
      </div>
      <ul className="max-h-[320px] overflow-y-auto">
        {shown.map((p) => {
          const on = selected?.includes(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={selected ? !!on : undefined}
                onClick={() => onPick(p.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-slate-50',
                  on && 'bg-[#FBF3DD] hover:bg-[#FBF3DD]',
                )}
              >
                <Avatar name={p.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-slate-900">{p.name}</span>
                  <span className="block text-[11.5px] text-slate-500">{ROLE_LABEL[p.role]}</span>
                </span>
                {on && <Check className="size-4 text-[#A8761B]" />}
              </button>
            </li>
          );
        })}
        {shown.length === 0 && <li className="py-6 text-center text-[13px] text-slate-500">No one found</li>}
      </ul>
    </div>
  );
}

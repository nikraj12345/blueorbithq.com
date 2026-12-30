import * as React from 'react';
import type { Tone } from '@/lib/constants';
import { cn } from '@/lib/utils';

const tones: Record<Tone, string> = {
  gray: 'bg-[#f5f6fa] text-[#64748b]',
  blue: 'bg-[#e8f0fe] text-[#2563eb]',
  indigo: 'bg-[#edf0f7] text-[#1a2c63]',
  violet: 'bg-[#f1eaff] text-[#7c3aed]',
  amber: 'bg-[#fef3e0] text-[#d97706]',
  orange: 'bg-[#fef3e0] text-[#c2410c]',
  green: 'bg-[#e8f7ee] text-[#16a34a]',
  red: 'bg-[#fdecec] text-[#dc2626]',
  sky: 'bg-[#e8f0fe] text-[#0284c7]',
  teal: 'bg-[#e6f7f5] text-[#0f766e]',
  gold: 'bg-[#fbf3dd] text-[#a8761b]',
};

export function Badge({
  tone = 'gray',
  className,
  dot,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone; dot?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-[9px] py-[3px] text-[11px] font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
      {...props}
    >
      {dot && <span className="size-1.5 rounded-full bg-current opacity-70" />}
      {props.children}
    </span>
  );
}

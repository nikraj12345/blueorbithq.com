'use client';

import Link from 'next/link';
import { ArrowLeft, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function FeatureUnavailable({
  code = '404',
  icon: Icon,
  title,
  description,
  className,
  compact,
  action,
}: {
  code?: string;
  icon: LucideIcon;
  title: string;
  description?: string;
  className?: string;
  /** Shorter layout for panels inside a tab */
  compact?: boolean;
  action?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-center px-4',
        compact ? 'py-8' : 'min-h-[min(70vh,640px)] py-10',
        className,
      )}
    >
      <Card
        className={cn(
          'w-full border-[#E7EAF3] text-center shadow-[0_8px_30px_rgba(15,23,42,0.06)]',
          compact ? 'max-w-lg px-6 py-8' : 'max-w-md px-8 py-10',
        )}
      >
        <p
          className={cn(
            'font-bold leading-none tracking-tight text-[#E2E8F0]',
            compact ? 'text-[48px]' : 'text-[64px]',
          )}
          aria-hidden
        >
          {code}
        </p>
        <div className="bg-brand-50 text-brand-600 mx-auto -mt-2 mb-4 flex size-12 items-center justify-center rounded-full">
          <Icon className="size-5" aria-hidden />
        </div>
        <h1 className="text-lg font-semibold text-[#0F172A]">{title}</h1>
        {description && (
          <p className="mt-2 text-sm leading-relaxed text-[#64748B]">{description}</p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href="/dashboard" className={buttonVariants({ variant: 'secondary', size: 'md' })}>
            <ArrowLeft className="size-4" />
            Back to dashboard
          </Link>
          {action}
        </div>
      </Card>
    </div>
  );
}
'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { PropertyForm } from '@/components/properties/property-form';
import { PageHeader } from '@/components/ui/misc';

export default function NewPropertyPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Add property"
        description="Price changes are tracked automatically in the price history."
        back={
          <Link
            href="/properties"
            className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="size-4" /> Properties
          </Link>
        }
      />
      <PropertyForm />
    </div>
  );
}

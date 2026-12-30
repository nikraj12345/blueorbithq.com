'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PropertyForm } from '@/components/properties/property-form';
import { PageHeader, Skeleton } from '@/components/ui/misc';
import { useProperty } from '@/lib/queries';

export default function EditPropertyPage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading } = useProperty(id);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={data ? `Edit ${data.code}` : 'Edit property'}
        back={
          <Link
            href={`/properties/${id}`}
            className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="size-4" /> Back to property
          </Link>
        }
      />
      {isLoading || !data ? <Skeleton className="h-[600px] rounded-xl" /> : <PropertyForm property={data} />}
    </div>
  );
}

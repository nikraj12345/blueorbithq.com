'use client';

import { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { FeatureUnavailable } from '@/components/layout/feature-unavailable';
import { Button } from '@/components/ui/button';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <FeatureUnavailable
      code="500"
      icon={AlertTriangle}
      title="This page couldn’t load"
      description="Something went wrong while rendering this screen. Try again, or go back to the dashboard."
      action={
        <Button type="button" variant="primary" size="md" onClick={() => reset()}>
          Reload page
        </Button>
      }
    />
  );
}
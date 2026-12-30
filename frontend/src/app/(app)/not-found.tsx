'use client';

import { FileQuestion } from 'lucide-react';
import { FeatureUnavailable } from '@/components/layout/feature-unavailable';

export default function AppNotFound() {
  return (
    <FeatureUnavailable
      code="404"
      icon={FileQuestion}
      title="Page not found"
      description="This page isn’t in BlueOrbit HQ. Use the sidebar or return to the dashboard."
    />
  );
}
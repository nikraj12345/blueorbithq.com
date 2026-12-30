'use client';

import { FileQuestion } from 'lucide-react';
import { FeatureUnavailable } from '@/components/layout/feature-unavailable';
import { Logo } from '@/components/layout/logo';

export default function NotFound() {
  return (
    <div className="min-h-dvh bg-[#F8FAFC]">
      <div className="px-6 pt-8">
        <Logo light={false} />
      </div>
      <FeatureUnavailable
        code="404"
        icon={FileQuestion}
        title="Page not found"
        description="This link doesn’t exist or may have moved. Open the dashboard or use the menu to find what you need."
      />
    </div>
  );
}
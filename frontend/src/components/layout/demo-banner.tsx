'use client';

import { useEffect, useState } from 'react';

export function DemoBanner() {
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/v1/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!cancelled && body && typeof body.demoMode === 'boolean') setDemoMode(body.demoMode);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!demoMode) return null;

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-950">
      <strong>Demo mode</strong> — sample enquiries, mandates, clients & chats for BlueOrbit HQ. Passwords in README (
      <code className="rounded bg-amber-100 px-1">Password@123</code>).
    </div>
  );
}
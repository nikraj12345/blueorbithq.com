'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { Toaster } from 'sonner';
import { ApiError } from '@/lib/api';

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20_000,
            refetchOnWindowFocus: true,
            // Retry only transient server/network errors, never 4xx.
            retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster
        position="bottom-right"
        toastOptions={{
          duration: 3500,
          classNames: { description: '!text-white/75' },
          style: {
            background: '#0a1128',
            color: '#fff',
            border: 'none',
            borderLeft: '4px solid #e0b04a',
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 500,
          },
        }}
      />
    </QueryClientProvider>
  );
}

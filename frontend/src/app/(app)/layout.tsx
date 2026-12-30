'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { LogoMark } from '@/components/layout/logo';
import { AuthProvider, useAuth } from '@/lib/auth';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <Gate>{children}</Gate>
    </AuthProvider>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !user) router.replace('/login');
    if (user?.mustChangePassword) router.replace('/change-password');
  }, [isLoading, user, router]);

  if (!user || user.mustChangePassword) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <LogoMark className="size-12 animate-pulse" />
      </div>
    );
  }
  return <AppShell>{children}</AppShell>;
}

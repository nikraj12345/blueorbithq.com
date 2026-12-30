'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { LogoMark } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form-controls';
import { api, errorMessage } from '@/lib/api';
import { ME_KEY } from '@/lib/auth';
import type { Me } from '@/lib/types';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z
      .string()
      .min(8, 'At least 8 characters')
      .max(72, 'At most 72 characters')
      .regex(/[A-Za-z]/, 'Include at least one letter')
      .regex(/\d/, 'Include at least one number'),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
type FormValues = z.infer<typeof schema>;

export default function ChangePasswordPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ME_KEY, queryFn: () => api<Me>('/auth/me'), retry: false });
  const forced = me.data?.mustChangePassword;

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (v: FormValues) => {
    try {
      const user = await api<Me>('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: v.currentPassword, newPassword: v.newPassword },
      });
      qc.setQueryData(ME_KEY, user);
      toast.success('Password updated. Other devices have been signed out.');
      router.replace('/dashboard');
    } catch (err) {
      setError('currentPassword', { message: errorMessage(err) });
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">
        {!forced && (
          <Link
            href="/dashboard"
            className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="size-4" /> Back to dashboard
          </Link>
        )}
        <Card className="p-8">
          <div className="mb-6 flex items-center gap-3">
            <LogoMark />
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                {forced ? 'Set your password' : 'Change password'}
              </h1>
              <p className="text-sm text-slate-500">
                {forced
                  ? 'Your admin gave you a temporary password. Choose your own to continue.'
                  : me.data?.email}
              </p>
            </div>
          </div>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Field
              label={forced ? 'Temporary password' : 'Current password'}
              error={errors.currentPassword?.message}
            >
              <Input type="password" autoComplete="current-password" {...register('currentPassword')} />
            </Field>
            <Field
              label="New password"
              error={errors.newPassword?.message}
              hint="8+ characters with a letter and a number"
            >
              <Input type="password" autoComplete="new-password" {...register('newPassword')} />
            </Field>
            <Field label="Confirm new password" error={errors.confirm?.message}>
              <Input type="password" autoComplete="new-password" {...register('confirm')} />
            </Field>
            <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
              <ShieldCheck /> Update password
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

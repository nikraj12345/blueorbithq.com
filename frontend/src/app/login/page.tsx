'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Logo } from '@/components/layout/logo';
import { BRAND_LEGAL_NAME, BRAND_TAGLINE, BRAND_SITE_URL } from '@/lib/brand';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form-controls';
import { api, errorMessage } from '@/lib/api';
import { ME_KEY } from '@/lib/auth';
import type { Me } from '@/lib/types';

const schema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});
type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  return (
    <div className="grid h-dvh min-h-0 overflow-y-auto lg:grid-cols-[1.1fr_1fr]">
      <BrandPanel />
      <div className="flex items-center justify-center bg-white px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo light={false} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Sign in to manage leads, pipeline, and client relationships for {BRAND_LEGAL_NAME}.
          </p>
          <Suspense>
            <LoginForm />
          </Suspense>
          <p className="mt-10 text-xs text-slate-400">
            Trouble signing in? Ask your admin to reset your password.
          </p>
        </div>
      </div>
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const { user } = await api<{ user: Me }>('/auth/login', { method: 'POST', body: values });
      qc.setQueryData(ME_KEY, user);
      const next = params.get('next');
      const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
      router.replace(user.mustChangePassword ? '/change-password' : safeNext);
    } catch (err) {
      setServerError(errorMessage(err, 'Could not sign in'));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5" noValidate>
      {serverError && (
        <div
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          role="alert"
        >
          {serverError}
        </div>
      )}
      <Field label="Email" htmlFor="email" error={errors.email?.message}>
        <div className="relative">
          <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            id="email"
            type="email"
            autoComplete="username"
            placeholder="you@blueorbithq.com"
            className="h-11 pl-9"
            aria-invalid={!!errors.email}
            {...register('email')}
          />
        </div>
      </Field>
      <Field label="Password" htmlFor="password" error={errors.password?.message}>
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            className="h-11 pr-10 pl-9"
            aria-invalid={!!errors.password}
            {...register('password')}
          />
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-slate-600"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
        Sign in
      </Button>
    </form>
  );
}

function BrandPanel() {
  return (
    <div className="bg-brand-900 relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />
      <div className="bg-gold-500/10 pointer-events-none absolute -right-32 -bottom-32 size-[28rem] rounded-full blur-3xl" />
      <Logo className="relative" />
      <div className="relative max-w-md">
        <p className="text-gold-400 text-sm font-medium tracking-wide uppercase">{BRAND_TAGLINE}</p>
        <h2 className="mt-4 text-4xl leading-tight font-semibold text-white">
          Build stronger teams. Scale smarter.
        </h2>
        <ul className="text-brand-200 mt-8 space-y-3">
          {[
            'Consulting, HR, recruitment & staffing inquiries in one pipeline',
            'Meta and website leads routed to the right owner automatically',
            'Pan-India coordination for team leads and leadership',
          ].map((t) => (
            <li key={t} className="flex items-start gap-3 text-[15px]">
              <span className="bg-gold-400 mt-2 size-1.5 shrink-0 rounded-full" />
              {t}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-brand-400 relative text-xs">
        © {new Date().getFullYear()}{' '}
        <a href={BRAND_SITE_URL} className="hover:text-brand-200 underline-offset-2 hover:underline">
          {BRAND_LEGAL_NAME}
        </a>
        . All rights reserved.
      </p>
    </div>
  );
}

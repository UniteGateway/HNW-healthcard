'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { registerSchema, type RegisterInput } from '@hnw/validation';
import { Button, Card, Field, Input, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { AuthShell } from '@/components/auth-shell';
import { IMG } from '@/components/visuals';

export default function RegisterPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const { register, handleSubmit, formState } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema.omit({ acceptTerms: true, marketing: true })) as never });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      await api('/auth/register', { body: { ...v, phone: v.phone || undefined, acceptTerms: consent, marketing } });
      await qc.invalidateQueries();
      router.push('/membership/card-comparison');
    } catch (e) {
      setError((e as Error).message);
    }
  });
  const err = formState.errors;
  return (
    <AuthShell image={IMG.familyGenerations} title="Create your HNW account" subtitle="Members can request eligible bed admissions, lab tests, home-care staff and home equipment. Providers register their organisation after signing up.">
      <Card className="p-6 sm:p-7">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Field label="Full name" htmlFor="name" error={err.name?.message} required><Input id="name" autoComplete="name" aria-invalid={!!err.name} {...register('name')} /></Field>
          <Field label="Email" htmlFor="email" error={err.email?.message} required><Input id="email" type="email" autoComplete="email" aria-invalid={!!err.email} {...register('email')} /></Field>
          <Field label="Mobile (optional)" htmlFor="phone" error={err.phone?.message}><Input id="phone" type="tel" autoComplete="tel" placeholder="98765 43210" {...register('phone', { setValueAs: (v) => (v ? String(v).replace(/\s/g, '') : undefined) })} /></Field>
          <Field label="Password" htmlFor="password" hint="At least 10 characters with a letter and a number." error={err.password?.message} required><Input id="password" type="password" autoComplete="new-password" aria-invalid={!!err.password} {...register('password')} /></Field>
          <label className="flex items-start gap-2 text-sm text-slate-600">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I agree to the Terms and the Privacy Notice, and consent to HNW processing my personal data to provide marketplace services (DPDP Act, 2023). I can withdraw consent at any time.</span>
          </label>
          <label className="flex items-start gap-2 text-sm text-slate-600">
            <input type="checkbox" className="mt-1" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
            <span>Optional: send me offers and health-camp updates. You can change this any time under Consent management.</span>
          </label>
          {error && <Notice tone="danger">{error}</Notice>}
          <Button type="submit" variant="accent" className="w-full" loading={formState.isSubmitting} disabled={!consent}>Create account</Button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-600">Already registered? <Link className="font-semibold text-orange-600 hover:underline" href="/login">Sign in</Link></p>
      </Card>
    </AuthShell>
  );
}

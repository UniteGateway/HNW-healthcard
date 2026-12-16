'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { Gift } from 'lucide-react';
import { REFERRAL_CODE_RE, registerSchema, type RegisterInput } from '@hnw/validation';
import { Button, Card, Field, Input, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { AuthShell } from '@/components/auth-shell';
import { IMG } from '@/components/visuals';
import { formatINR } from '@/lib/format';

function RegisterForm() {
  const router = useRouter();
  const ref = (useSearchParams().get('ref') ?? '').toUpperCase();
  const [code, setCode] = useState(REFERRAL_CODE_RE.test(ref) ? ref : '');
  const valid = REFERRAL_CODE_RE.test(code);
  const look = useQuery({ queryKey: ['ref-code', code], queryFn: () => api<{ referrer: string; welcomeBonusPaise: number }>(`/rewards/code/${code}`), enabled: valid, retry: false });
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const { register, handleSubmit, formState } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema.omit({ acceptTerms: true, marketing: true })) as never });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      await api('/auth/register', { body: { ...v, phone: v.phone || undefined, acceptTerms: consent, marketing, referralCode: valid && look.data ? code : undefined } });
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
          <Field label="Referral code (optional)" htmlFor="ref" hint="From a friend’s invite link. Rewards are paid only when you buy a paid membership.">
            <Input id="ref" value={code} maxLength={8} autoComplete="off" placeholder="HNW•••••" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ''))} />
          </Field>
          {valid && look.data && <Notice tone="success" title={`Invited by ${look.data.referrer}`}><span className="inline-flex items-center gap-1.5"><Gift className="h-4 w-4" aria-hidden />{look.data.welcomeBonusPaise ? `You’ll get a ${formatINR(look.data.welcomeBonusPaise)} welcome bonus after you buy a paid membership, while the campaign budget lasts.` : 'Your friend will be thanked when you buy a paid membership.'}</span></Notice>}
          {code && (!valid || look.isError) && <p className="text-sm text-amber-700">{valid ? 'We couldn’t find that code. You can still sign up without it.' : 'Referral codes look like HNWAB2CD.'}</p>}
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

export default function RegisterPage() {
  return <Suspense fallback={null}><RegisterForm /></Suspense>;
}

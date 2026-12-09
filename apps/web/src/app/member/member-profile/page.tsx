'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck } from 'lucide-react';
import { Badge, Button, Card, ErrorState, Field, Input, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';

interface Profile { name: string; email: string; phone: string | null; phoneVerifiedAt: string | null; city: string | null; createdAt: string; isDemo: boolean }

function ProfileForm() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['profile'], queryFn: () => api<Profile>('/me/profile') });
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  useEffect(() => { if (q.data) { setName(q.data.name); setCity(q.data.city ?? ''); } }, [q.data]);
  const save = useMutation({ mutationFn: () => api<Profile>('/me/profile', { method: 'PATCH', body: { name, ...(city ? { city } : {}) } }), onSuccess: (d) => { qc.setQueryData(['profile'], d); qc.invalidateQueries({ queryKey: ['me'] }); qc.invalidateQueries({ queryKey: ['member-home'] }); } });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data!;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card className="p-6">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Full name" htmlFor="name" required><Input id="name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={120} /></Field>
          <Field label="City" htmlFor="city" hint="Used to show the benefits and providers available near you."><Input id="city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Pune" /></Field>
          <Field label="Email" htmlFor="email" hint="Contact support to change your sign-in email."><Input id="email" value={p.email} disabled /></Field>
          {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
          {save.isSuccess && <Notice tone="success">Profile saved.</Notice>}
          <Button type="submit" loading={save.isPending} disabled={name.trim().length < 2}>Save changes</Button>
        </form>
      </Card>
      <Card className="h-fit p-6">
        <p className="text-sm font-semibold text-navy">Mobile number</p>
        {p.phone ? <p className="mt-1 text-lg font-semibold text-navy">+91 {p.phone}</p> : <p className="mt-1 text-sm text-slate-500">Not added</p>}
        <div className="mt-2">{p.phoneVerifiedAt ? <Badge tone="success"><BadgeCheck className="mr-1 inline h-3 w-3" />Verified</Badge> : <Badge tone="warning">Not verified</Badge>}</div>
        <Link href="/auth/mobile-otp" className={buttonClass({ variant: 'secondary', size: 'sm', className: 'mt-4' })}>{p.phoneVerifiedAt ? 'Change number' : 'Verify with OTP'}</Link>
        <p className="mt-5 text-xs text-slate-500">Member since {fmtDate(p.createdAt)}{p.isDemo && ' · sample account'}</p>
      </Card>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">My HNW</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Member profile</h1>
      <RequireAuth>{() => <ProfileForm />}</RequireAuth>
    </div>
  );
}

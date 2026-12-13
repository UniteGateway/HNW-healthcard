'use client';
import Link from 'next/link';
import { Suspense, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { Button, Card, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { AuthShell } from '@/components/auth-shell';
import type { Details } from '@/lib/member';

function Confirm({ token }: { token: string }) {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: () => api<{ email: string }>('/auth/email/confirm', { body: { token } }), onSuccess: () => qc.invalidateQueries() });
  const once = useRef(false);
  useEffect(() => { if (!once.current) { once.current = true; m.mutate(); } }, [m]);
  if (m.isPending || m.isIdle) return <LoadingBlock rows={2} />;
  if (m.error) return <Notice tone="danger" title="Link not valid">{(m.error as Error).message} <Link href="/auth/email-verification" className="underline">Send a new link</Link></Notice>;
  return (
    <Card className="p-6 text-center">
      <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
      <p className="mt-3 text-lg font-semibold text-navy">Email verified</p>
      <p className="text-sm text-slate-600">{m.data!.email} is confirmed. You can now recover your account by email.</p>
      <Link href="/member" className={buttonClass({ variant: 'accent', className: 'mt-5' })}>Go to my HNW</Link>
    </Card>
  );
}

function Send() {
  const me = useMe();
  const d = useQuery({ queryKey: ['details'], queryFn: () => api<Details>('/me/details'), enabled: !!me.data });
  const m = useMutation({ mutationFn: () => api<{ sentTo?: string; alreadyVerified?: boolean; devLink?: string }>('/me/email/verify', { method: 'POST' }) });
  if (me.isLoading || d.isLoading) return <LoadingBlock rows={3} />;
  if (!me.data) return <Notice tone="info">Sign in to verify your email. <Link href="/login?next=/auth/email-verification" className="font-semibold underline">Sign in</Link></Notice>;
  if (d.data?.emailVerified) return <Notice tone="success" title="Already verified">{d.data.email} is verified.</Notice>;
  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600"><MailCheck className="h-5 w-5" /></span>
        <div><p className="font-semibold text-navy">{d.data?.email}</p><p className="text-sm text-slate-600">We’ll send a link that works for 24 hours.</p></div>
      </div>
      {m.data?.sentTo && (
        <Notice tone="success" className="mt-4" title="Check your inbox">
          Link sent to {m.data.sentTo}.
          {m.data.devLink && <span className="mt-2 block rounded-lg bg-white/70 p-2 text-xs">Test mode — no email provider is connected, so the link is shown here: <Link href={m.data.devLink} className="font-semibold underline">Open verification link</Link></span>}
        </Notice>
      )}
      {m.error && <Notice tone="danger" className="mt-4">{(m.error as Error).message}</Notice>}
      <Button variant="accent" className="mt-5 w-full" loading={m.isPending} onClick={() => m.mutate()}>{m.data ? 'Send again' : 'Send verification link'}</Button>
    </Card>
  );
}

function Inner() {
  const token = useSearchParams().get('token');
  return (
    <AuthShell title="Verify your email" subtitle="A verified email lets you recover your account and receive receipts.">
      {token ? <Confirm token={token} /> : <Send />}
    </AuthShell>
  );
}

export default function EmailVerification() {
  return <Suspense><Inner /></Suspense>;
}

'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Smartphone } from 'lucide-react';
import { Button, Card, Field, Input, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { AuthShell } from '@/components/auth-shell';
import { TwoFactorStep, type TwoFactorChallenge } from '@/components/two-factor-step';

interface OtpSent { ok: boolean; expiresInSeconds: number; devCode?: string }

function OtpFlow() {
  const { data: me } = useMe();
  const purpose = me ? 'VERIFY_PHONE' : 'LOGIN';
  const router = useRouter();
  const next = useSearchParams().get('next');
  const qc = useQueryClient();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<OtpSent | null>(null);
  const [left, setLeft] = useState(0);
  const [challenge, setChallenge] = useState<string | null>(null);
  useEffect(() => {
    if (!left) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  const send = useMutation({ mutationFn: () => api<OtpSent>('/auth/otp/request', { body: { phone, purpose } }), onSuccess: (r) => { setSent(r); setLeft(30); setCode(''); } });
  const verify = useMutation({
    mutationFn: () => api<TwoFactorChallenge>('/auth/otp/verify', { body: { phone, purpose, code } }),
    onSuccess: async (r) => {
      if (r?.twoFactorRequired && r.challenge) { setChallenge(r.challenge); return; }
      await qc.invalidateQueries();
      router.push(me ? '/member' : next && next.startsWith('/') && !next.startsWith('//') ? next : '/member');
    },
  });
  return (
    <Card className="p-6 sm:p-7">
      {challenge ? (
        <TwoFactorStep challenge={challenge} onCancel={() => { setChallenge(null); setSent(null); verify.reset(); }} onDone={async () => { await qc.invalidateQueries(); router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/member'); }} />
      ) : !sent ? (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
          <Field label="Mobile number" htmlFor="phone" hint="Indian mobile number. Standard SMS rates may apply." required>
            <div className="flex">
              <span className="inline-flex items-center rounded-l-xl bg-navy-50 px-3 text-sm font-medium text-navy ring-1 ring-inset ring-navy-100">+91</span>
              <Input id="phone" type="tel" inputMode="numeric" autoComplete="tel-national" className="rounded-l-none" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
            </div>
          </Field>
          {send.error && <Notice tone="danger">{(send.error as Error).message}</Notice>}
          <Button type="submit" variant="accent" className="w-full" loading={send.isPending} disabled={phone.replace(/\D/g, '').length < 10}>Send code</Button>
        </form>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); verify.mutate(); }}>
          <p className="text-sm text-slate-600">{me ? 'We sent a 6-digit code to' : 'If this number is registered and verified, we sent a 6-digit code to'} <strong className="text-navy">+91 {phone}</strong>. It expires in 5 minutes.</p>
          {sent.devCode && <Notice tone="info" title="Test mode">No SMS provider is connected. Your code is <strong className="font-mono">{sent.devCode}</strong>.</Notice>}
          <Field label="Verification code" htmlFor="code" required>
            <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="text-center font-mono text-2xl tracking-[0.5em]" />
          </Field>
          {verify.error && <Notice tone="danger">{(verify.error as Error).message}</Notice>}
          <Button type="submit" variant="accent" className="w-full" loading={verify.isPending} disabled={code.length !== 6}>{me ? 'Verify number' : 'Sign in'}</Button>
          <div className="flex justify-between text-sm">
            <button type="button" className="text-navy underline" onClick={() => { setSent(null); verify.reset(); }}>Change number</button>
            <button type="button" className="text-navy underline disabled:no-underline disabled:opacity-50" disabled={left > 0 || send.isPending} onClick={() => send.mutate()}>{left > 0 ? `Resend in ${left}s` : 'Resend code'}</button>
          </div>
        </form>
      )}
      {!me && <p className="mt-5 text-center text-sm text-slate-600">Prefer a password? <Link href="/login" className="font-semibold text-orange-600 hover:underline">Sign in with email</Link></p>}
    </Card>
  );
}

function Page() {
  const { data: me } = useMe();
  return (
    <AuthShell title={me ? 'Verify your mobile number' : 'Sign in with your mobile'} subtitle={me ? 'A verified number lets you sign in with a one-time code and receive booking updates.' : 'Use the mobile number verified on your HNW account.'}>
      <div className="mb-4 flex items-center gap-2 text-sm text-slate-600"><Smartphone className="h-4 w-4 text-orange" aria-hidden /> One-time codes are single-use, expire after 5 minutes and lock after 5 wrong attempts.</div>
      <Suspense><OtpFlow /></Suspense>
    </AuthShell>
  );
}

export default Page;

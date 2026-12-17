'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, Input, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { AuthShell } from '@/components/auth-shell';
import { TwoFactorStep, type TwoFactorChallenge } from '@/components/two-factor-step';
import { startAuthentication } from '@simplewebauthn/browser';
import { Fingerprint } from 'lucide-react';

const DEMO = ['member', 'hospital', 'lab', 'equipment', 'agency', 'doctor', 'admin'];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<string | null>(null);
  async function finish() {
    await qc.invalidateQueries();
    const next = params.get('next');
    router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/member');
  }
  async function passkey() {
    setBusy(true);
    setError(null);
    try {
      const { options, ceremony } = await api<{ options: Parameters<typeof startAuthentication>[0]['optionsJSON']; ceremony: string }>('/auth/passkey/options', { method: 'POST' });
      const response = await startAuthentication({ optionsJSON: options });
      await api('/auth/passkey/login', { body: { ceremony, response } });
      await finish();
    } catch (err) {
      const msg = (err as Error).message;
      setError(/NotAllowed|cancel|timed out/i.test(msg) ? 'Passkey sign-in was cancelled.' : msg);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<TwoFactorChallenge>('/auth/login', { body: { email, password } });
      if (r?.twoFactorRequired && r.challenge) { setChallenge(r.challenge); return; }
      await finish();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthShell title="Welcome back" subtitle="Members, providers and HNW administrators use the same sign-in.">
      <Card className="p-6 sm:p-7">
        {challenge ? <TwoFactorStep challenge={challenge} onDone={finish} onCancel={() => { setChallenge(null); setPassword(''); }} /> : <>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Email" htmlFor="email" required>
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Password" htmlFor="password" required>
            <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <p className="-mt-2 text-right"><Link href="/auth/account-recovery" className="text-xs font-semibold text-orange-600 hover:underline">Forgot password?</Link></p>
          {error && <Notice tone="danger">{error}</Notice>}
          <Button type="submit" variant="accent" className="w-full" loading={busy}>Sign in</Button>
        </form>
        <button type="button" onClick={passkey} disabled={busy} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-navy ring-1 ring-navy-100 hover:bg-soft disabled:opacity-60"><Fingerprint className="h-4 w-4" /> Sign in with a passkey</button>
        <Link href="/auth/mobile-otp" className="mt-2 flex h-11 w-full items-center justify-center rounded-full text-sm font-semibold text-navy ring-1 ring-navy-100 hover:bg-soft">Sign in with mobile OTP</Link>
        <p className="mt-5 text-center text-sm text-slate-600">New to HNW? <Link href="/register" className="font-semibold text-orange-600 hover:underline">Create an account</Link></p>
        </>}
      </Card>
      <div className="mt-5 rounded-2xl border border-dashed border-navy-100 bg-white/60 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Demo accounts (sample data)</p>
        <p className="mt-1 text-xs text-slate-500">Password for all: <code className="rounded bg-navy-50 px-1">HnwDemo@2026</code> · tap to fill</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {DEMO.map((d) => (
            <button key={d} type="button" className="rounded-full bg-white px-3 py-1 text-xs font-medium capitalize text-navy ring-1 ring-navy-100 transition hover:bg-navy hover:text-white" onClick={() => { setEmail(`${d}@hnw-demo.example`); setPassword('HnwDemo@2026'); }}>
              {d}
            </button>
          ))}
        </div>
      </div>
    </AuthShell>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}

'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, Input, Notice } from '@hnw/ui';
import { api } from '@/lib/api';

const DEMO = ['member', 'hospital', 'lab', 'equipment', 'agency', 'doctor', 'admin'];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/auth/login', { body: { email, password } });
      await qc.invalidateQueries();
      const next = params.get('next');
      router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/marketplace');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight text-navy">Sign in</h1>
      <p className="mt-1 text-sm text-slate-600">Members, providers and HNW administrators use the same sign-in.</p>
      <Card className="mt-6 p-6">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Email" htmlFor="email" required>
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Password" htmlFor="password" required>
            <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          {error && <Notice tone="danger">{error}</Notice>}
          <Button type="submit" className="w-full" loading={busy}>Sign in</Button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-600">New to HNW? <Link href="/register" className="font-medium text-navy underline">Create an account</Link></p>
      </Card>
      <Card className="mt-4 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Demo accounts (sample data)</p>
        <p className="mt-1 text-xs text-slate-500">Password for all: <code>HnwDemo@2026</code></p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {DEMO.map((d) => (
            <button key={d} type="button" className="rounded-full bg-navy-50 px-2.5 py-1 text-xs font-medium text-navy hover:bg-navy-100" onClick={() => { setEmail(`${d}@hnw-demo.example`); setPassword('HnwDemo@2026'); }}>
              {d}
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}

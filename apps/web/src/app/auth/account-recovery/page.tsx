'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Mail, Smartphone } from 'lucide-react';
import { Button, Card, Field, Input, Notice, Tabs, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { AuthShell } from '@/components/auth-shell';

const RULE = 'At least 10 characters, with a letter and a number.';

function Done() {
  return (
    <Card className="p-6 text-center">
      <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
      <p className="mt-3 text-lg font-semibold text-navy">Password changed</p>
      <p className="text-sm text-slate-600">All devices were signed out. If you use two-factor sign-in you will still need your code.</p>
      <Link href="/login" className={buttonClass({ variant: 'accent', className: 'mt-5' })}>Sign in</Link>
    </Card>
  );
}

function NewPassword({ token }: { token: string }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const m = useMutation({ mutationFn: () => api('/auth/recovery/reset', { body: { token, password: pw } }) });
  if (m.isSuccess) return <Done />;
  return (
    <Card className="p-6">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <Field label="New password" htmlFor="pw" hint={RULE} required><Input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label="Type it again" htmlFor="pw2" required error={pw2 && pw !== pw2 ? 'The passwords do not match' : undefined}><Input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        <Button type="submit" variant="accent" className="w-full" loading={m.isPending} disabled={pw.length < 10 || pw !== pw2}>Set new password</Button>
      </form>
    </Card>
  );
}

function ByEmail() {
  const [email, setEmail] = useState('');
  const m = useMutation({ mutationFn: () => api<{ message: string; devLink?: string }>('/auth/recovery/request', { body: { email } }) });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Email you signed up with" htmlFor="em" required><Input id="em" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      {m.data && <Notice tone="success">{m.data.message}{m.data.devLink && <span className="mt-2 block rounded-lg bg-white/70 p-2 text-xs">Test mode — no email provider is connected: <Link className="font-semibold underline" href={m.data.devLink}>Open reset link</Link></span>}</Notice>}
      {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      <Button type="submit" variant="accent" className="w-full" loading={m.isPending} disabled={!email.includes('@')}>Send reset link</Button>
    </form>
  );
}

function ByMobile() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const send = useMutation({ mutationFn: () => api<{ devCode?: string }>('/auth/otp/request', { body: { phone, purpose: 'RESET_PASSWORD' } }) });
  const reset = useMutation({ mutationFn: () => api('/auth/recovery/reset-otp', { body: { phone, code, password: pw } }) });
  if (reset.isSuccess) return <Done />;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (send.isSuccess) reset.mutate(); else send.mutate(); }}>
      <Field label="Verified mobile number" htmlFor="ph" required><Input id="ph" type="tel" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} disabled={send.isSuccess} /></Field>
      {send.isSuccess && <>
        <Notice tone="info">If this number is verified on an account, we sent a 6-digit code.{send.data?.devCode && <span className="block text-xs">Test mode code: <b>{send.data.devCode}</b></span>}</Notice>
        <Field label="Code" htmlFor="cd" required><Input id="cd" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
        <Field label="New password" htmlFor="npw" hint={RULE} required><Input id="npw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      </>}
      {(send.error || reset.error) && <Notice tone="danger">{((send.error ?? reset.error) as Error).message}</Notice>}
      <Button type="submit" variant="accent" className="w-full" loading={send.isPending || reset.isPending} disabled={send.isSuccess ? code.length !== 6 || pw.length < 10 : phone.length !== 10}>{send.isSuccess ? 'Set new password' : 'Send code'}</Button>
    </form>
  );
}

function Inner() {
  const token = useSearchParams().get('token');
  const [tab, setTab] = useState('email');
  return (
    <AuthShell title={token ? 'Choose a new password' : 'Recover your account'} subtitle={token ? 'The link works once, for 30 minutes.' : 'We never ask for your password or codes on the phone.'}>
      {token ? <NewPassword token={token} /> : (
        <Card className="p-6">
          <Tabs value={tab} onChange={setTab} items={[{ value: 'email', label: <span className="flex items-center gap-1.5"><Mail className="h-4 w-4" /> Email</span> }, { value: 'mobile', label: <span className="flex items-center gap-1.5"><Smartphone className="h-4 w-4" /> Mobile</span> }]} />
          <div className="mt-5">{tab === 'email' ? <ByEmail /> : <ByMobile />}</div>
        </Card>
      )}
      <p className="mt-5 text-center text-sm text-slate-600">Remembered it? <Link href="/login" className="font-semibold text-orange-600">Sign in</Link> · <Link href="/support" className="font-semibold text-navy">Get help</Link></p>
    </AuthShell>
  );
}

export default function AccountRecovery() {
  return <Suspense><Inner /></Suspense>;
}

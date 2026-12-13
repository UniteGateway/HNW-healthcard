'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, KeyRound, ShieldCheck, ShieldOff } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';

interface Status { enabled: boolean; enabledAt: string | null; pendingSetup: boolean; backupCodesLeft: number }

function Codes({ codes }: { codes: string[] }) {
  return (
    <Notice tone="warning" title="Save your backup codes now">
      <p className="mb-2">Each code works once if you lose your phone. They won&apos;t be shown again.</p>
      <div className="grid grid-cols-2 gap-1.5 font-mono text-sm sm:grid-cols-4">{codes.map((c) => <span key={c} className="rounded bg-white px-2 py-1 text-center text-navy ring-1 ring-amber-200">{c}</span>)}</div>
      <button type="button" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold underline" onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}><Copy className="h-4 w-4" /> Copy codes</button>
    </Notice>
  );
}

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['2fa'], queryFn: () => api<Status>('/me/2fa') });
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const done = () => { setCode(''); qc.invalidateQueries({ queryKey: ['2fa'] }); };
  const start = useMutation({ mutationFn: () => api<{ secret: string; uri: string }>('/me/2fa/setup', { method: 'POST' }), onSuccess: setSetup });
  const enable = useMutation({ mutationFn: () => api<{ backupCodes: string[] }>('/me/2fa/enable', { method: 'POST', body: { code } }), onSuccess: (r) => { setCodes(r.backupCodes); setSetup(null); done(); } });
  const disable = useMutation({ mutationFn: () => api('/me/2fa/disable', { method: 'POST', body: { code } }), onSuccess: () => { setCodes(null); done(); } });
  const regen = useMutation({ mutationFn: () => api<{ backupCodes: string[] }>('/me/2fa/backup-codes', { method: 'POST', body: { code } }), onSuccess: (r) => { setCodes(r.backupCodes); done(); } });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const s = q.data!;
  const err = (start.error ?? enable.error ?? disable.error ?? regen.error) as Error | null;
  return (
    <div className="space-y-5">
      {codes && <Codes codes={codes} />}
      {err && <Notice tone="danger">{err.message}</Notice>}
      {s.enabled ? (
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-green-600" /> Two-factor sign-in is on</span>} description={`Since ${fmtDate(s.enabledAt)} · ${s.backupCodesLeft} backup codes left`} action={<Badge tone="success">Protected</Badge>} />
          <CardBody className="space-y-3">
            {s.backupCodesLeft <= 2 && <Notice tone="warning">You are running out of backup codes. Make new ones.</Notice>}
            <Field label="Code from your authenticator app" htmlFor="c2" hint="Needed to make changes. To turn off, a backup code also works."><Input id="c2" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.trim())} className="max-w-xs font-mono" /></Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={code.length < 6} loading={regen.isPending} onClick={() => regen.mutate()}><KeyRound className="h-4 w-4" /> New backup codes</Button>
              <Button variant="danger" disabled={code.length < 6} loading={disable.isPending} onClick={() => disable.mutate()}><ShieldOff className="h-4 w-4" /> Turn off</Button>
            </div>
          </CardBody>
        </Card>
      ) : setup ? (
        <Card>
          <CardHeader title="Add HNW to your authenticator app" description="Use Google Authenticator, Microsoft Authenticator or any app that supports time-based codes." />
          <CardBody className="grid gap-5 sm:grid-cols-[200px_1fr]">
            <div className="rounded-2xl bg-white p-3 ring-1 ring-navy-100"><QRCodeSVG value={setup.uri} size={176} aria-label="QR code for your authenticator app" /></div>
            <div className="space-y-3 text-sm">
              <p>1. Scan the QR code, or enter this key: <code className="block break-all rounded bg-navy-50 px-2 py-1 font-mono text-navy">{setup.secret}</code></p>
              <Field label="2. Enter the 6-digit code it shows" htmlFor="c1"><Input id="c1" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="max-w-[10rem] font-mono text-lg tracking-widest" /></Field>
              <Button variant="accent" disabled={code.length !== 6} loading={enable.isPending} onClick={() => enable.mutate()}>Turn on</Button>
            </div>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader title="Two-factor sign-in is off" description="Add a second step when you sign in: a code from an app on your phone. It protects your health records even if your password leaks." action={<Badge tone="warning">Recommended</Badge>} />
          <CardBody><Button variant="accent" loading={start.isPending} onClick={() => start.mutate()}><ShieldCheck className="h-4 w-4" /> Set up two-factor sign-in</Button><p className="mt-2 text-xs text-slate-500">Turning it on signs out your other devices.</p></CardBody>
        </Card>
      )}
    </div>
  );
}

export default function TwoFactor() {
  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Security" title="Two-factor sign-in" description="A code from your phone in addition to your password." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

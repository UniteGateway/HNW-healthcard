'use client';
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button, Field, Input, Notice } from '@hnw/ui';
import { api } from '@/lib/api';

export interface TwoFactorChallenge { twoFactorRequired?: boolean; challenge?: string }

/** Second sign-in step: a code from the authenticator app, or a backup code. */
export function TwoFactorStep({ challenge, onDone, onCancel }: { challenge: string; onDone: () => void | Promise<void>; onCancel: () => void }) {
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/auth/login/2fa', { body: { challenge, code: code.trim().toUpperCase() } });
      await onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="flex items-start gap-3 rounded-2xl bg-navy-50/70 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-navy" />
        <p className="text-sm text-slate-700"><b className="text-navy">Two-factor sign-in is on.</b> {backup ? 'Enter one of your backup codes. Each works once.' : 'Enter the 6-digit code from your authenticator app.'}</p>
      </div>
      <Field label={backup ? 'Backup code' : 'Authenticator code'} htmlFor="tfa" required>
        <Input id="tfa" autoFocus inputMode={backup ? 'text' : 'numeric'} autoComplete="one-time-code" maxLength={backup ? 9 : 6} value={code}
          onChange={(e) => setCode(backup ? e.target.value : e.target.value.replace(/\D/g, ''))} className="font-mono text-lg tracking-widest" placeholder={backup ? 'XXXX-XXXX' : '123456'} />
      </Field>
      {error && <Notice tone="danger">{error}</Notice>}
      <Button type="submit" variant="accent" className="w-full" loading={busy} disabled={backup ? code.length < 8 : code.length !== 6}>Verify and sign in</Button>
      <div className="flex justify-between text-sm">
        <button type="button" className="text-navy underline" onClick={() => { setBackup(!backup); setCode(''); setError(null); }}>{backup ? 'Use authenticator app' : 'Use a backup code'}</button>
        <button type="button" className="text-slate-500 underline" onClick={onCancel}>Start again</button>
      </div>
    </form>
  );
}

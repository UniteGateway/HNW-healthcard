'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { startRegistration } from '@simplewebauthn/browser';
import { Fingerprint, KeyRound, Laptop, Smartphone, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, LoadingBlock, Notice, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { ago, fmtDate } from '@/lib/format';

interface Pk { id: string; name: string; createdAt: string; lastUsedAt: string | null; transports: string[] }

const guessName = () => {
  if (typeof navigator === 'undefined') return 'Passkey';
  const ua = navigator.userAgent;
  return /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android phone' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : 'This device';
};

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['passkeys'], queryFn: () => api<Pk[]>('/me/passkeys') });
  const [name, setName] = useState(guessName);
  const add = useMutation({
    mutationFn: async () => {
      const { options, ceremony } = await api<{ options: Parameters<typeof startRegistration>[0]['optionsJSON']; ceremony: string }>('/me/passkeys/options', { method: 'POST' });
      const response = await startRegistration({ optionsJSON: options });
      return api('/me/passkeys', { body: { ceremony, response, name } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['passkeys'] }),
  });
  const del = useMutation({ mutationFn: (id: string) => api(`/me/passkeys/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['passkeys'] }) });
  const supported = typeof window !== 'undefined' && 'PublicKeyCredential' in window;
  const err = (add.error ?? del.error) as Error | null;
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Add a passkey" description="Sign in with your fingerprint, face or screen lock instead of a password. Your fingerprint never leaves your device; HNW only stores a public key." />
        <CardBody className="space-y-3">
          {!supported && <Notice tone="warning">This browser does not support passkeys.</Notice>}
          <Field label="Name this device" htmlFor="pkname"><Input id="pkname" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="max-w-xs" /></Field>
          {err && <Notice tone="danger">{/NotAllowed|cancel/i.test(err.message) ? 'The passkey was not created. You may have cancelled it.' : err.message}</Notice>}
          {add.isSuccess && <Notice tone="success">Passkey added. Next time, choose “Sign in with a passkey”.</Notice>}
          <Button variant="accent" disabled={!supported} loading={add.isPending} onClick={() => add.mutate()}><Fingerprint className="h-4 w-4" /> Add a passkey</Button>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Your passkeys" description="Remove any you no longer use, such as an old phone." />
        <CardBody>
          {q.isLoading ? <LoadingBlock rows={2} /> : !q.data?.length ? <EmptyState title="No passkeys yet" description="You sign in with your password or a mobile code." /> : (
            <ul className="divide-y divide-navy-50">
              {q.data.map((p) => {
                const Icon = /phone|iPhone|Android/i.test(p.name) ? Smartphone : /Mac|PC|Windows|Laptop/i.test(p.name) ? Laptop : KeyRound;
                return (
                  <li key={p.id} className="flex items-center gap-3 py-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-navy-50 text-navy"><Icon className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1"><p className="font-medium text-navy">{p.name}</p><p className="text-xs text-slate-500">Added {fmtDate(p.createdAt)} · {p.lastUsedAt ? `last used ${ago(p.lastUsedAt)}` : 'not used yet'}</p></div>
                    {p.transports.includes('internal') && <Badge tone="info">Built-in</Badge>}
                    <Button variant="ghost" size="sm" aria-label={`Remove ${p.name}`} onClick={() => del.mutate(p.id)}><Trash2 className="h-4 w-4" /></Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function BiometricLogin() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Security" title="Fingerprint & face sign-in" description="Passkeys work on phones and computers with a fingerprint reader, face unlock or screen lock." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

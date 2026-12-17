'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { MemberPage } from '@/components/member-ui';

function Inner() {
  const q = useQuery({ queryKey: ['deactivation'], queryFn: () => api<{ blockers: string[]; canDeactivate: boolean }>('/me/deactivation') });
  const [f, setF] = useState({ password: '', reason: '' });
  const m = useMutation({ mutationFn: () => api('/me/deactivate', { method: 'POST', body: { password: f.password, reason: f.reason || undefined } }), onSuccess: () => { window.location.href = '/?deactivated=1'; } });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  const c = q.data!;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="What deactivation does" />
        <CardBody className="space-y-2 text-sm text-slate-600">
          <p>• You are signed out everywhere and stop receiving notifications.</p>
          <p>• Your card stops working at partners while you are away.</p>
          <p>• Your data is kept. <strong>Sign in again at any time to reactivate.</strong></p>
          <p>• Your membership period keeps running; it is not paused or refunded.</p>
          <p className="pt-2">Want your data removed instead? <Link href="/support/data-deletion" className="font-semibold text-orange">Delete your account</Link>.</p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Deactivate my account" />
        <CardBody>
          {!c.canDeactivate ? (
            <Notice tone="warning"><p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> Finish or cancel these first:</p><ul className="mt-2 list-disc pl-5">{c.blockers.map((b) => <li key={b}>{b}</li>)}</ul></Notice>
          ) : (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
              <Field label="Why are you leaving? (optional)" htmlFor="d-r"><Textarea id="d-r" rows={3} maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
              <Field label="Confirm your password" htmlFor="d-p" required><Input id="d-p" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
              {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
              <Button type="submit" variant="danger" loading={m.isPending} disabled={!f.password}>Deactivate</Button>
            </form>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function AccountDeactivationPage() {
  return <MemberPage title="Deactivate account" description="Take a break from HNW. Your data is kept and you can come back.">{() => <Inner />}</MemberPage>;
}

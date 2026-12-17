'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Trash2, XCircle } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, PageHeader, Textarea } from '@hnw/ui';
import { DELETION_COOLING_DAYS, DELETION_EFFECTS } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['privacy'], queryFn: () => api<{ deletion: { scheduledFor: string } | null }>('/me/privacy') });
  const [confirm, setConfirm] = useState('');
  const [reason, setReason] = useState('');
  const req = useMutation({ mutationFn: () => api('/me/deletion', { method: 'POST', body: { confirm, reason: reason || undefined } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['privacy'] }) });
  const cancel = useMutation({ mutationFn: () => api('/me/deletion/cancel', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['privacy'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const d = q.data?.deletion;
  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardHeader title="What is deleted" /><CardBody><ul className="space-y-2 text-sm">{DELETION_EFFECTS.removed.map((x) => <li key={x} className="flex gap-2"><XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />{x}</li>)}</ul></CardBody></Card>
        <Card><CardHeader title="What the law requires us to keep" /><CardBody><ul className="space-y-2 text-sm">{DELETION_EFFECTS.kept.map((x) => <li key={x} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />{x}</li>)}</ul><p className="mt-3 text-xs text-slate-500">Kept records are no longer linked to your name.</p></CardBody></Card>
      </div>
      {d ? (
        <Card>
          <CardHeader title="Deletion scheduled" description={`Your account will be deleted on ${fmtDate(d.scheduledFor)}.`} />
          <CardBody className="space-y-3"><p className="text-sm text-slate-600">Changed your mind? Cancel now and nothing will be deleted.</p>{cancel.error && <Notice tone="danger">{(cancel.error as Error).message}</Notice>}<Button variant="secondary" loading={cancel.isPending} onClick={() => cancel.mutate()}>Cancel deletion</Button></CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader title="Delete my account" description={`You have ${DELETION_COOLING_DAYS} days to change your mind. Download your data first if you want a copy.`} />
          <CardBody className="space-y-3">
            <Field label="Why are you leaving?" htmlFor="why" hint="Optional"><Textarea id="why" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <Field label='Type "DELETE" to confirm' htmlFor="conf" required><Input id="conf" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></Field>
            {req.error && <Notice tone="danger">{(req.error as Error).message}</Notice>}
            <Button variant="danger" disabled={confirm !== 'DELETE'} loading={req.isPending} onClick={() => req.mutate()}><Trash2 className="h-4 w-4" /> Schedule deletion</Button>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

export default function DataDeletion() {
  return (
    <div className="max-w-4xl">
      <PageHeader eyebrow="Privacy" title="Delete my account" description="Your right to erasure. Active memberships are not refunded on deletion." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

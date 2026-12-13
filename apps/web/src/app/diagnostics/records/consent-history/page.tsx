'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, ShieldCheck } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import type { ConsentHistory } from '@/lib/labs';

function Inner() {
  const shared = useSearchParams().get('shared') === '1';
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['records', 'consent'], queryFn: () => api<ConsentHistory>('/records/consent-history') });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/records/shares/${id}/revoke`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['records'] }) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="space-y-6">
      {shared && <Notice tone="success">Records shared. The doctor has been notified.</Notice>}
      <Card>
        <CardHeader title="Doctors with access" action={<Link href="/diagnostics/records/share" className={buttonClass({ variant: 'accent', size: 'sm' })}>Share records</Link>} />
        <CardBody className="space-y-3">
          {d.shares.length === 0 ? <EmptyState icon={<ShieldCheck className="h-8 w-8" />} title="You have not shared any records" /> : d.shares.map((s) => (
            <div key={s.id} className="rounded-2xl p-4 ring-1 ring-navy-100">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-navy">{s.doctor} {s.active ? <Badge tone="success">Active</Badge> : <Badge>{s.revokedAt ? 'Removed' : 'Expired'}</Badge>}</p>
                  <p className="text-xs text-slate-500">{s.specialty}{s.org && ` · ${s.org}`} · given {fmtDate(s.createdAt)} · {s.revokedAt ? `removed ${fmtDate(s.revokedAt)}` : `until ${fmtDate(s.expiresAt)}`} · viewed {s.views} time{s.views === 1 ? '' : 's'}</p>
                  <p className="mt-1 text-sm text-slate-700">Purpose: {s.purpose}</p>
                  <p className="mt-1 text-sm text-slate-600">{s.records.map((r) => r.title).join(' · ')}</p>
                </div>
                {s.active && <Button size="sm" variant="secondary" disabled={revoke.isPending} onClick={() => revoke.mutate(s.id)}>Remove access</Button>}
              </div>
            </div>
          ))}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Access log" description="Every time a doctor or lab opened one of your records." />
        <CardBody>
          {d.accesses.length === 0 ? <p className="text-sm text-slate-500">No one else has opened your records.</p> : (
            <ul className="divide-y divide-navy-50 text-sm">{d.accesses.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-2 py-2.5"><Eye className="h-4 w-4 text-slate-400" /><span className="font-medium text-navy">{a.viewer}</span><span className="text-slate-600">{a.action.toLowerCase()} — {a.record}</span><span className="ml-auto text-xs text-slate-500">{fmtDateTime(a.at)}</span></li>)}</ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
export default function ConsentHistoryPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Medical records" title="Consent history" description="Who you have shared records with, and every time they were opened." />
      <Suspense fallback={<LoadingBlock rows={6} />}><RequireAuth>{() => <Inner />}</RequireAuth></Suspense>
    </div>
  );
}

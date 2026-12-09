'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, ShieldCheck } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Table, Td, cn } from '@hnw/ui';
import { CONSENT_PURPOSES } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';

interface Consents {
  version: string;
  purposes: Array<{ code: string; title: string; description: string; required: boolean; granted: boolean; version: string | null; updatedAt: string | null }>;
  history: Array<{ id: string; purpose: string; granted: boolean; version: string; createdAt: string }>;
}

function Toggle({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onChange}
      className={cn('relative h-7 w-12 shrink-0 rounded-full transition focus-visible:ring-4 focus-visible:ring-orange-200 disabled:cursor-not-allowed', on ? 'bg-emerald-500' : 'bg-slate-300', disabled && 'opacity-60')}>
      <span className={cn('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition', on ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

function ConsentCentre() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['consents'], queryFn: () => api<Consents>('/me/consents') });
  const m = useMutation({ mutationFn: (v: { purpose: string; granted: boolean }) => api<Consents>('/me/consents', { body: v }), onSuccess: (d) => qc.setQueryData(['consents'], d) });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data!;
  const title = (code: string) => CONSENT_PURPOSES.find((p) => p.code === code)?.title ?? code;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Your choices" description={`Notice version ${c.version}. Changes take effect immediately and are recorded.`} />
        <CardBody>
          <ul className="divide-y divide-navy-50">
            {c.purposes.map((p) => (
              <li key={p.code} className="flex items-start justify-between gap-4 py-4">
                <div>
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-navy">{p.title} {p.required ? <Badge><Lock className="mr-1 inline h-3 w-3" />Required</Badge> : <Badge tone="info">Optional</Badge>}</p>
                  <p className="mt-0.5 text-sm text-slate-600">{p.description}</p>
                  <p className="mt-1 text-xs text-slate-500">{p.updatedAt ? `${p.granted ? 'Given' : 'Withdrawn'} ${fmtDateTime(p.updatedAt)} · version ${p.version}` : 'Not given'}</p>
                </div>
                <Toggle label={p.title} on={p.granted} disabled={p.required || m.isPending} onChange={() => m.mutate({ purpose: p.code, granted: !p.granted })} />
              </li>
            ))}
          </ul>
          {m.error && <Notice tone="danger" className="mt-3">{(m.error as Error).message}</Notice>}
          <p className="mt-4 flex gap-2 rounded-xl bg-soft p-3 text-xs text-slate-600"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />Required consents can only be withdrawn by closing your account. Your medical records are never shared with vendors, advertisers or financial institutions without your explicit permission for that specific purpose.</p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Consent history" description="An append-only record of every choice you made." />
        <CardBody>
          <Table head={['When', 'Purpose', 'Choice', 'Version']}>
            {c.history.map((h) => (
              <tr key={h.id}><Td className="whitespace-nowrap text-xs">{fmtDateTime(h.createdAt)}</Td><Td>{title(h.purpose)}</Td><Td>{h.granted ? <Badge tone="success">Given</Badge> : <Badge>Withdrawn</Badge>}</Td><Td className="text-xs">{h.version}</Td></tr>
            ))}
          </Table>
        </CardBody>
      </Card>
    </div>
  );
}

export default function ConsentPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Privacy</p>
      <h1 className="text-3xl font-bold tracking-tight text-navy">Consent management</h1>
      <p className="mb-6 mt-1 text-sm text-slate-600">Control how HNW uses your personal data, under the Digital Personal Data Protection Act, 2023.</p>
      <RequireAuth>{() => <ConsentCentre />}</RequireAuth>
    </div>
  );
}

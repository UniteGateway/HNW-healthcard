'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Droplet } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { BLOOD_BANK_CATEGORY_LABEL, CREDENTIAL_LABELS } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago } from '@/lib/format';
import { ReasonAction, StateBadge, useCan } from '@/components/admin-ui';

interface Row { id: string; name: string; city: string; status: string; category: string; open24x7: boolean; isDemo: boolean; available: number; expiring7d: number; expired30: number; openRequests: number; pendingTests: number; stockUpdatedAt: string | null; licences: { ok: boolean; missing: string[]; expired: string[]; expiringSoon: string[] } }
interface Data { totals: { banks: number; verified: number; donors: number; requests30: number; issued30: number }; banks: Row[] }

export default function AdminBloodBanks() {
  const qc = useQueryClient();
  const manage = useCan('providers.manage');
  const q = useQuery({ queryKey: ['admin', 'providers', 'blood'], queryFn: () => api<Data>('/admin/blood-banks') });
  const sweep = useMutation({ mutationFn: () => api<{ units: number; requests: number }>('/admin/blood-banks/expire-due', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'providers', 'blood'] }) });
  const lbl = (xs: string[]) => xs.map((x) => CREDENTIAL_LABELS[x as keyof typeof CREDENTIAL_LABELS]?.split(' (')[0] ?? x).join(', ');
  return (
    <div className="space-y-6">
      <PageHeader title="Blood banks" description="Licensed blood centres, live stock health and request load. HNW never sees donor test results or patient details here." actions={manage && <Button variant="secondary" loading={sweep.isPending} onClick={() => sweep.mutate()}>Run expiry sweep</Button>} />
      {sweep.isSuccess && <Notice tone="success">Expiry sweep done.</Notice>}
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Blood centres" value={q.data!.totals.banks} hint={`${q.data!.totals.verified} verified`} accent="navy" icon={<Droplet className="h-5 w-5" />} />
            <Stat label="Registered donors" value={q.data!.totals.donors} accent="red" />
            <Stat label="Requests, 30 days" value={q.data!.totals.requests30} accent="orange" />
            <Stat label="Issued, 30 days" value={q.data!.totals.issued30} accent="green" />
            <Stat label="Licence problems" value={q.data!.banks.filter((b) => !b.licences.ok || b.licences.expiringSoon.length).length} accent="gold" />
          </div>
          {!q.data!.banks.length ? <EmptyState title="No blood centres yet" /> : (
            <Card><Table head={['Blood centre', 'Status', 'Licences', 'Stock', 'Expiring 7d / wasted 30d', 'Open requests', 'Tests pending', '']}>
              {q.data!.banks.map((b) => (
                <tr key={b.id}>
                  <Td><span className="font-medium">{b.name}</span>{b.isDemo && <Badge tone="gold" className="ml-2">Sample</Badge>}<span className="block text-xs text-slate-500">{b.city} · {BLOOD_BANK_CATEGORY_LABEL[b.category as keyof typeof BLOOD_BANK_CATEGORY_LABEL] ?? b.category}{b.open24x7 ? ' · 24 × 7' : ''}</span></Td>
                  <Td><StateBadge state={b.status} /></Td>
                  <Td>{!b.licences.ok ? <Badge tone="danger" title={lbl([...b.licences.missing, ...b.licences.expired])}>{b.licences.expired.length ? 'Expired' : 'Missing'}</Badge> : b.licences.expiringSoon.length ? <Badge tone="warning" title={lbl(b.licences.expiringSoon)}>Expiring soon</Badge> : <Badge tone="success">OK</Badge>}</Td>
                  <Td className="tabular-nums">{b.available}<span className="block text-[11px] text-slate-500">{b.stockUpdatedAt ? `updated ${ago(b.stockUpdatedAt)}` : 'never updated'}</span></Td>
                  <Td className="tabular-nums">{b.expiring7d} / <span className={b.expired30 ? 'text-red-700' : ''}>{b.expired30}</span></Td>
                  <Td className="tabular-nums">{b.openRequests}</Td>
                  <Td className="tabular-nums">{b.pendingTests}</Td>
                  <Td>{manage && (b.status === 'VERIFIED'
                    ? <ReasonAction label="Suspend" variant="danger" title={`Suspend ${b.name}`} endpoint={`/admin/providers/${b.id}/action`} body={{ action: 'SUSPEND' }} invalidate={[['admin', 'providers']]} confirmLabel="Suspend" description="The centre disappears from search and can’t accept requests. Open requests stay with the centre so patients aren’t stranded." />
                    : b.status === 'SUSPENDED' ? <ReasonAction label="Reinstate" title={`Reinstate ${b.name}`} endpoint={`/admin/providers/${b.id}/action`} body={{ action: 'REINSTATE' }} invalidate={[['admin', 'providers']]} confirmLabel="Reinstate" description="Licences are re-checked before reinstating." /> : null)}</Td>
                </tr>
              ))}
            </Table></Card>
          )}
        </>
      )}
    </div>
  );
}

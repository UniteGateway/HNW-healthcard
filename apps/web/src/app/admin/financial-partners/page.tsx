'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Landmark } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, LoadingBlock, Modal, Notice, PageHeader, Stat, Table, Td, Textarea, cn } from '@hnw/ui';
import { CREDENTIAL_LABELS, PARTNER_KIND_LABEL, SUBTYPE_LABEL, type PartnerKind } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago } from '@/lib/format';
import { ReasonAction, StateBadge, useCan } from '@/components/admin-ui';
import { keyFacts, type Product } from '@/components/wealth-ui';

interface Partner { id: string; name: string; legalName: string; city: string; verificationStatus: string; isDemo: boolean; kind: PartnerKind | null; regulator: string | null; registrationNo: string | null; grievanceOfficer: string | null; licences: { ok: boolean; missing: string[]; expired: string[]; expiringSoon: string[] }; products: Record<string, number>; applications: number; overdueClaims: number }
type QueueProduct = Product & { submittedAt: string | null; partnerStatus: string; problems: string[] };
const lbl = (xs: string[]) => xs.map((x) => CREDENTIAL_LABELS[x as keyof typeof CREDENTIAL_LABELS]?.split(' (')[0] ?? x).join(', ');

function Review({ p, onClose }: { p: QueueProduct; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const m = useMutation({ mutationFn: (decision: 'APPROVE' | 'REJECT' | 'PAUSE') => api(`/admin/finance/products/${p.id}/review`, { method: 'POST', body: { decision, note: note || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'finance'] }); onClose(); } });
  const d = p.details;
  return (
    <Modal open onClose={onClose} title={p.name}
      footer={<div className="flex flex-wrap gap-2">
        {p.status === 'PENDING_REVIEW' && <Button variant="accent" loading={m.isPending && m.variables === 'APPROVE'} disabled={p.problems.length > 0} onClick={() => m.mutate('APPROVE')}>Approve — go live</Button>}
        {p.status === 'PENDING_REVIEW' && <Button variant="danger" loading={m.isPending && m.variables === 'REJECT'} onClick={() => m.mutate('REJECT')}>Send back</Button>}
        {p.status === 'LIVE' && <Button variant="danger" loading={m.isPending} onClick={() => m.mutate('PAUSE')}>Pause product</Button>}
      </div>}>
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">{p.partner.name} · {p.partner.regulator} {p.partner.registrationNo} · {SUBTYPE_LABEL[p.subtype]}</p>
        <p>{p.summary}</p>
        <dl className="grid grid-cols-2 gap-2 rounded-2xl bg-soft p-3">{keyFacts(p).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-semibold text-navy">{v}</dd></div>)}</dl>
        {d.features.length > 0 && <div><p className="font-medium text-navy">Features</p><ul className="list-disc pl-5">{d.features.map((f) => <li key={f}>{f}</li>)}</ul></div>}
        {d.exclusions.length > 0 && <div><p className="font-medium text-navy">Exclusions</p><ul className="list-disc pl-5">{d.exclusions.map((f) => <li key={f}>{f}</li>)}</ul></div>}
        {p.problems.length > 0 ? <Notice tone="danger" title="Can’t approve yet"><ul className="list-disc pl-4">{p.problems.map((x) => <li key={x}>{x}</li>)}</ul></Notice> : <Notice tone="success">Disclosures complete, no promises of guaranteed returns found, partner verified with valid licences.</Notice>}
        <Field label="Note to the partner (required to send back or pause)" htmlFor="rn"><Textarea id="rn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      </div>
    </Modal>
  );
}

export default function AdminFinancialPartners() {
  const manage = useCan('finance.manage');
  const providers = useCan('providers.manage');
  const [tab, setTab] = useState<'PENDING_REVIEW' | 'LIVE' | 'PAUSED'>('PENDING_REVIEW');
  const [open, setOpen] = useState<QueueProduct | null>(null);
  const partners = useQuery({ queryKey: ['admin', 'finance', 'partners'], queryFn: () => api<Partner[]>('/admin/finance/partners') });
  const products = useQuery({ queryKey: ['admin', 'finance', 'products', tab], queryFn: () => api<QueueProduct[]>(`/admin/finance/products?status=${tab}`) });
  const ps = partners.data ?? [];
  return (
    <div className="space-y-6">
      <PageHeader title="Financial partners" description="Banks, NBFCs, insurers and SEBI/AMFI-registered advisers. Each product is reviewed before members see it. HNW staff never see applicants’ details here." />
      {partners.isLoading ? <LoadingBlock rows={4} /> : partners.error ? <ErrorState error={partners.error} /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Partners" value={ps.length} hint={`${ps.filter((p) => p.verificationStatus === 'VERIFIED').length} verified`} accent="navy" icon={<Landmark className="h-5 w-5" />} />
            <Stat label="Live products" value={ps.reduce((s, p) => s + (p.products.LIVE ?? 0), 0)} accent="green" />
            <Stat label="Waiting for review" value={ps.reduce((s, p) => s + (p.products.PENDING_REVIEW ?? 0), 0)} accent="orange" />
            <Stat label="Overdue claim decisions" value={ps.reduce((s, p) => s + p.overdueClaims, 0)} accent="red" hint="Over 30 days" />
          </div>
          <Card>
            <CardHeader title="Partners" />
            {!ps.length ? <EmptyState title="No financial partners yet" /> : (
              <Table head={['Partner', 'Status', 'Regulator', 'Licences', 'Products', 'Applications', 'Overdue claims', '']}>
                {ps.map((p) => (
                  <tr key={p.id}>
                    <Td><span className="font-medium">{p.name}</span>{p.isDemo && <Badge tone="gold" className="ml-2">Sample</Badge>}<span className="block text-xs text-slate-500">{p.kind ? PARTNER_KIND_LABEL[p.kind] : 'Profile incomplete'} · {p.city}</span></Td>
                    <Td><StateBadge state={p.verificationStatus} /></Td>
                    <Td className="text-xs">{p.regulator ?? '—'}<span className="block font-mono">{p.registrationNo ?? ''}</span></Td>
                    <Td>{!p.licences.ok ? <Badge tone="danger" title={lbl([...p.licences.missing, ...p.licences.expired])}>{p.licences.expired.length ? 'Expired' : 'Missing'}</Badge> : p.licences.expiringSoon.length ? <Badge tone="warning">Expiring soon</Badge> : <Badge tone="success">OK</Badge>}</Td>
                    <Td className="text-xs tabular-nums">{Object.entries(p.products).map(([k, v]) => `${v} ${k.toLowerCase().replace('_', ' ')}`).join(', ') || '—'}</Td>
                    <Td className="tabular-nums">{p.applications}</Td>
                    <Td className={cn('tabular-nums', p.overdueClaims && 'font-semibold text-red-700')}>{p.overdueClaims}</Td>
                    <Td>{providers && (p.verificationStatus === 'VERIFIED'
                      ? <ReasonAction label="Suspend" variant="danger" title={`Suspend ${p.name}`} endpoint={`/admin/providers/${p.id}/action`} body={{ action: 'SUSPEND' }} invalidate={[['admin', 'finance']]} confirmLabel="Suspend" description="Its products disappear from the marketplace. Open applications stay with the partner so members aren’t stranded." />
                      : p.verificationStatus === 'SUSPENDED' ? <ReasonAction label="Reinstate" title={`Reinstate ${p.name}`} endpoint={`/admin/providers/${p.id}/action`} body={{ action: 'REINSTATE' }} invalidate={[['admin', 'finance']]} confirmLabel="Reinstate" description="Licences are re-checked before reinstating." /> : null)}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </>
      )}
      <Card>
        <CardHeader title="Products" description="Approve only complete disclosures from verified partners." action={
          <div role="tablist" className="flex gap-1">{(['PENDING_REVIEW', 'LIVE', 'PAUSED'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('rounded-full px-3 py-1.5 text-sm', tab === t ? 'bg-navy text-white' : 'ring-1 ring-navy-100')}>{t === 'PENDING_REVIEW' ? 'Waiting' : t === 'LIVE' ? 'Live' : 'Paused'}</button>)}</div>
        } />
        {products.isLoading ? <CardBody><LoadingBlock rows={3} /></CardBody> : products.error ? <CardBody><ErrorState error={products.error} /></CardBody> : !products.data!.length ? <CardBody><p className="text-sm text-slate-500">Nothing here.</p></CardBody> : (
          <Table head={['Product', 'Partner', 'Type', 'Submitted', 'Checks', '']}>
            {products.data!.map((p) => (
              <tr key={p.id}>
                <Td className="font-medium">{p.name}{p.isDemo && <Badge tone="gold" className="ml-2">Sample</Badge>}</Td>
                <Td>{p.partner.name}<span className="block text-xs text-slate-500">{p.partnerStatus.toLowerCase()}</span></Td>
                <Td>{SUBTYPE_LABEL[p.subtype]}</Td>
                <Td>{p.submittedAt ? ago(p.submittedAt) : '—'}</Td>
                <Td>{p.problems.length ? <Badge tone="danger">{p.problems.length} problem{p.problems.length > 1 ? 's' : ''}</Badge> : <Badge tone="success">Complete</Badge>}</Td>
                <Td>{manage && <Button size="sm" variant="secondary" onClick={() => setOpen(p)}>{p.status === 'PENDING_REVIEW' ? 'Review' : 'Open'}</Button>}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {open && <Review p={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

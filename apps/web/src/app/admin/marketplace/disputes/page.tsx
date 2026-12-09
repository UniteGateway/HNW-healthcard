'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Select, Tabs, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDateTime, formatINR, humanize } from '@/lib/format';
import { useMe, isAdmin } from '@/lib/session';
import { StatusBadge } from '@/components/status';

interface D { id: string; status: string; reason: string; description: string; raisedByParty: string; claimedPaise: number | null; outcome: string | null; refundPaise: number; resolutionNote: string | null; createdAt: string; resolvedAt: string | null; booking: { id: string; code: string; status: string; paidPaise: number; refundedPaise: number; totalPaise: number; providerOrg: { displayName: string }; requesterOrg: { displayName: string } | null; resource: { title: string } } }

function Resolve({ d, onClose }: { d: D; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ outcome: 'NO_REFUND', rupees: '', resolutionNote: '' });
  const refundable = d.booking.paidPaise - d.booking.refundedPaise;
  const m = useMutation({ mutationFn: () => api(`/admin/disputes/${d.id}/resolve`, { method: 'POST', body: { outcome: f.outcome, refundPaise: Math.round(Number(f.rupees || 0) * 100), resolutionNote: f.resolutionNote } }), onSuccess: () => { qc.invalidateQueries(); onClose(); } });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <p className="text-sm text-slate-600">Refundable balance: <strong>{formatINR(refundable)}</strong>. Refunds are posted to the ledger and a credit note is issued. A held settlement is released on resolution.</p>
      <Field label="Outcome" htmlFor="o"><Select id="o" value={f.outcome} onChange={(e) => setF({ ...f, outcome: e.target.value })}><option value="NO_REFUND">No refund</option><option value="REFUND_PARTIAL">Partial refund</option><option value="REFUND_FULL">Full refund of balance</option></Select></Field>
      {f.outcome === 'REFUND_PARTIAL' && <Field label="Refund (₹)" htmlFor="r"><Input id="r" type="number" min={1} max={refundable / 100} step="0.01" value={f.rupees} onChange={(e) => setF({ ...f, rupees: e.target.value })} required /></Field>}
      <Field label="Resolution note (shared with both parties)" htmlFor="n" required><Textarea id="n" rows={3} value={f.resolutionNote} onChange={(e) => setF({ ...f, resolutionNote: e.target.value })} required minLength={5} /></Field>
      {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      <Button loading={m.isPending}>Resolve dispute</Button>
    </form>
  );
}

export default function Disputes() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [tab, setTab] = useState<'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | ''>('OPEN');
  const [sel, setSel] = useState<D | null>(null);
  const q = useQuery({ queryKey: ['admin', 'disputes', tab], queryFn: () => api<D[]>(`/admin/disputes${tab ? `?status=${tab}` : ''}`) });
  const assign = useMutation({ mutationFn: (id: string) => api(`/admin/disputes/${id}/assign`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries() });
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Trust & safety" title="Disputes" description="Settlement to the provider is held while a dispute is open." />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'OPEN', label: 'Open' }, { value: 'UNDER_REVIEW', label: 'Under review' }, { value: 'RESOLVED', label: 'Resolved' }, { value: '', label: 'All' }]} />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <EmptyState title="No disputes" /> : (
        <div className="space-y-3">
          {q.data.map((d) => (
            <Card key={d.id} className="p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:justify-between">
                <div className="text-sm">
                  <p className="font-semibold text-navy">{humanize(d.reason)} <StatusBadge status={d.status} /></p>
                  <p className="text-xs text-slate-500"><Link href={`/admin/marketplace/bookings/${d.booking.id}`} className="underline">{d.booking.code}</Link> · {d.booking.resource.title} · {d.booking.providerOrg.displayName} ← {d.booking.requesterOrg?.displayName ?? 'HNW member'} · raised by {d.raisedByParty.toLowerCase()} {fmtDateTime(d.createdAt)}</p>
                  <p className="mt-2 text-slate-700">{d.description}</p>
                  <p className="mt-1 text-xs text-slate-500">Paid {formatINR(d.booking.paidPaise)} · refunded {formatINR(d.booking.refundedPaise)}{d.claimedPaise ? ` · claimed ${formatINR(d.claimedPaise)}` : ''}</p>
                  {d.outcome && <p className="mt-2 text-sm"><strong>{humanize(d.outcome)}</strong>{d.refundPaise > 0 && ` — ${formatINR(d.refundPaise)}`}: {d.resolutionNote}</p>}
                </div>
                {isAdmin(me) && d.status !== 'RESOLVED' && (
                  <div className="flex shrink-0 gap-2">
                    {d.status === 'OPEN' && <Button size="sm" variant="secondary" onClick={() => assign.mutate(d.id)}>Take ownership</Button>}
                    <Button size="sm" onClick={() => setSel(d)}>Resolve</Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!sel} onClose={() => setSel(null)} title={`Resolve ${sel?.booking.code ?? ''}`}>{sel && <Resolve d={sel} onClose={() => setSel(null)} />}</Modal>
    </div>
  );
}

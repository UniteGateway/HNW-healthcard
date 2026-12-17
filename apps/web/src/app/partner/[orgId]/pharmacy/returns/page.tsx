'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, EmptyState, ErrorState, Field, LoadingBlock, Modal, Notice, PageHeader, Textarea } from '@hnw/ui';
import { RETURN_REASON_LABEL, type ReturnReason } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useOrg } from '../../org-context';
import { PharmacyTabs } from '../shared';

type Ret = { id: string; code: string; status: string; reason: ReturnReason; note: string | null; amountPaise: number; restocked: boolean; decisionNote: string | null; createdAt: string; decidedAt: string | null; order: { id: string; code: string; deliveredAt: string | null }; items: Array<{ name: string; qty: number; schedule: string | null }> };

export default function Returns() {
  const { org, canOperate } = useOrg();
  const qc = useQueryClient();
  const [open, setOpen] = useState<Ret | null>(null);
  const [note, setNote] = useState('');
  const [restock, setRestock] = useState(false);
  const q = useQuery({ queryKey: ['pharmacy-ws', org.id, 'returns'], queryFn: () => api<Ret[]>(`/orgs/${org.id}/pharmacy/returns`) });
  const m = useMutation({ mutationFn: (decision: 'APPROVED' | 'REJECTED') => api(`/pharmacy/staff/returns/${open!.id}/decide`, { body: { decision, restock, note: note || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['pharmacy-ws'] }); setOpen(null); setNote(''); setRestock(false); } });
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Pharmacy" title="Returns" description="Members can ask to return within 7 days of delivery. Approving refunds the member and reverses that amount from your earnings, with HNW’s commission." />
      <PharmacyTabs orgId={org.id} />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState title="No returns" /> : (
        <div className="space-y-3">
          {q.data!.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-4 rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy">{r.code} · <Link href={`/partner/${org.id}/pharmacy/orders/${r.order.id}`} className="underline">{r.order.code}</Link></p>
                <p className="text-sm text-slate-600">{RETURN_REASON_LABEL[r.reason]} · {r.items.map((i) => `${i.name} × ${i.qty}`).join(', ')} · {formatINR(r.amountPaise)}</p>
                {r.note && <p className="text-sm text-slate-500">Member: “{r.note}”</p>}
                <p className="text-xs text-slate-400">Requested {fmtDate(r.createdAt)}{r.decidedAt ? ` · decided ${fmtDate(r.decidedAt)}` : ''}{r.restocked ? ' · restocked' : ''}</p>
              </div>
              {r.status === 'REQUESTED' ? (canOperate ? <Button variant="accent" onClick={() => setOpen(r)}>Review</Button> : <Badge tone="warning">Waiting</Badge>) : <Badge tone={r.status === 'APPROVED' ? 'success' : 'danger'}>{r.status === 'APPROVED' ? 'Approved' : 'Declined'}</Badge>}
            </div>
          ))}
        </div>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={`Return ${open?.code ?? ''}`} footer={<><Button variant="secondary" disabled={note.trim().length < 3} loading={m.isPending && m.variables === 'REJECTED'} onClick={() => m.mutate('REJECTED')}>Decline</Button><Button variant="accent" loading={m.isPending && m.variables === 'APPROVED'} onClick={() => m.mutate('APPROVED')}>Approve and refund {open ? formatINR(open.amountPaise) : ''}</Button></>}>
        {open && <div className="space-y-3">
          <p className="text-sm text-slate-700">{RETURN_REASON_LABEL[open.reason]} · {open.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</p>
          {open.reason === 'NOT_NEEDED' ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" checked={restock} onChange={(e) => setRestock(e.target.checked)} /> Unopened and sealed — put back in stock</label> : <Notice tone="info">Damaged, wrong or near-expiry medicines are never put back on sale.</Notice>}
          <Field label="Note to the member" htmlFor="rn" hint="Required to decline"><Textarea id="rn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        </div>}
      </Modal>
    </div>
  );
}

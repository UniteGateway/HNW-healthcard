'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, LoadingBlock, Modal, PageHeader, Textarea } from '@hnw/ui';
import { MART_RETURN_REASON_LABEL, type MartReturnReason } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useOrg } from '../../org-context';
import { SellerTabs, sellerKey } from '../shared';

interface Ret { id: string; code: string; qty: number; reason: MartReturnReason; details: string | null; status: string; amountPaise: number; restocked: boolean; decisionNote: string | null; createdAt: string; decidedAt: string | null; item: { name: string; unit: string; food: boolean; productId: string }; order: { id: string; code: string; deliveredAt: string | null } }

export default function SellerReturns() {
  const { org, canOperate } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: sellerKey(org.id, 'returns'), queryFn: () => api<Ret[]>(`/orgs/${org.id}/mart/returns`) });
  const [open, setOpen] = useState<{ r: Ret; decision: 'APPROVED' | 'REJECTED' } | null>(null);
  const [note, setNote] = useState('');
  const [restock, setRestock] = useState(false);
  const m = useMutation({ mutationFn: () => api(`/mart/seller/returns/${open!.r.id}/decide`, { body: { decision: open!.decision, restock, note: note || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: sellerKey(org.id) }); setOpen(null); setNote(''); setRestock(false); } });
  const canRestock = (r: Ret) => !r.item.food && !['DAMAGED', 'EXPIRED'].includes(r.reason);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Returns" description="Decide within 3 working days. An approved return refunds the member automatically and is deducted from that order’s payout." />
      <SellerTabs orgId={org.id} />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<RotateCcw className="h-8 w-8" />} title="No returns" description="Return requests from members appear here." /> : (
        <div className="space-y-3">{q.data!.map((r) => (
          <Card key={r.id}><CardBody className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="font-medium text-navy">{r.qty} × {r.item.name}</p>
              <p className="text-xs text-slate-500">{r.code} · <Link href={`/partner/${org.id}/seller/orders/${r.order.id}`} className="underline">{r.order.code}</Link> · requested {fmtDate(r.createdAt)}</p>
              <p className="text-sm"><Badge tone={['DAMAGED', 'WRONG_ITEM', 'EXPIRED'].includes(r.reason) ? 'warning' : 'neutral'}>{MART_RETURN_REASON_LABEL[r.reason]}</Badge>{r.details && <span className="ml-2 text-slate-600">“{r.details}”</span>}</p>
              {r.decisionNote && <p className="text-xs text-slate-600">Your note: {r.decisionNote}</p>}
            </div>
            <div className="flex flex-col items-end gap-2">
              <span className="text-sm font-semibold">{formatINR(r.amountPaise)}</span>
              {r.status === 'REQUESTED' && canOperate ? <div className="flex gap-2"><Button size="sm" variant="accent" onClick={() => { setOpen({ r, decision: 'APPROVED' }); setRestock(canRestock(r)); }}>Approve</Button><Button size="sm" variant="ghost" onClick={() => setOpen({ r, decision: 'REJECTED' })}>Reject</Button></div> : <Badge tone={r.status === 'APPROVED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'info'}>{r.status.toLowerCase()}{r.restocked ? ' · restocked' : ''}</Badge>}
            </div>
          </CardBody></Card>
        ))}</div>
      )}
      {open && (
        <Modal open onClose={() => setOpen(null)} title={open.decision === 'APPROVED' ? `Approve return ${open.r.code}?` : `Reject return ${open.r.code}?`} footer={<><Button variant="ghost" onClick={() => setOpen(null)}>Cancel</Button><Button variant={open.decision === 'APPROVED' ? 'accent' : 'danger'} disabled={m.isPending || (open.decision === 'REJECTED' && note.trim().length < 3)} onClick={() => m.mutate()}>{open.decision === 'APPROVED' ? `Refund ${formatINR(open.r.amountPaise)}` : 'Reject return'}</Button></>}>
          {open.decision === 'APPROVED' && (canRestock(open.r) ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} /> Put {open.r.qty} back into stock when it arrives</label> : <p className="text-sm text-slate-600">Food, damaged and expired items are not put back into stock.</p>)}
          <Field label={open.decision === 'REJECTED' ? 'Tell the member why (required)' : 'Note to the member (optional)'} htmlFor="n" className="mt-3"><Textarea id="n" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
          {open.decision === 'REJECTED' && <p className="mt-2 text-xs text-slate-500">The member can still raise a grievance with HNW if they disagree.</p>}
          {m.error && <p role="alert" className="mt-2 text-sm text-rose-700">{(m.error as Error).message}</p>}
        </Modal>
      )}
    </div>
  );
}

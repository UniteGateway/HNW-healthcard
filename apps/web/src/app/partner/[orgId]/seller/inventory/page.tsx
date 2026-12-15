'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useOrg } from '../../org-context';
import { SellerTabs, sellerKey, type SellerProduct } from '../shared';

interface Move { id: string; delta: number; reason: string; at: string }

function Adjust({ p, onClose }: { p: SellerProduct; onClose: () => void }) {
  const { org } = useOrg();
  const qc = useQueryClient();
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const moves = useQuery({ queryKey: sellerKey(org.id, 'moves', p.id), queryFn: () => api<Move[]>(`/mart/seller/products/${p.id}/moves`) });
  const m = useMutation({ mutationFn: () => api(`/mart/seller/products/${p.id}/stock`, { body: { delta: Number(delta), reason } }), onSuccess: () => { qc.invalidateQueries({ queryKey: sellerKey(org.id) }); onClose(); } });
  return (
    <Modal open onClose={onClose} title={`Stock: ${p.name}`} footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button variant="accent" disabled={!Number(delta) || reason.trim().length < 3 || m.isPending} onClick={() => m.mutate()}>Save change</Button></>}>
      <p className="text-sm text-slate-600">On hand now: <span className="font-semibold text-navy">{p.stock}</span></p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Change" htmlFor="d" hint="+20 for new stock, −3 for damaged"><Input id="d" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} /></Field>
        <Field label="Reason" htmlFor="r"><Input id="r" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. New delivery from supplier" maxLength={200} /></Field>
      </div>
      {m.error && <p role="alert" className="mt-2 text-sm text-rose-700">{(m.error as Error).message}</p>}
      <p className="mt-4 text-sm font-medium text-navy">Recent changes</p>
      {moves.isLoading ? <LoadingBlock rows={2} /> : <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto text-xs text-slate-600">{(moves.data ?? []).map((mv) => <li key={mv.id} className="flex justify-between gap-2"><span>{fmtDateTime(mv.at)} · {mv.reason}</span><span className={mv.delta < 0 ? 'text-rose-700' : 'text-emerald-700'}>{mv.delta > 0 ? '+' : ''}{mv.delta}</span></li>)}{!moves.data?.length && <li>No changes yet.</li>}</ul>}
    </Modal>
  );
}

export default function Inventory() {
  const { org, canOperate } = useOrg();
  const q = useQuery({ queryKey: sellerKey(org.id, 'products', ''), queryFn: () => api<SellerProduct[]>(`/orgs/${org.id}/mart/products`) });
  const [open, setOpen] = useState<SellerProduct | null>(null);
  const list = [...(q.data ?? [])].sort((a, b) => a.stock - b.stock);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Inventory" description="Stock is reserved the moment a member pays, and returned if an order is cancelled. Every change is recorded." />
      <SellerTabs orgId={org.id} />
      <Card><CardHeader title="Stock levels" description="Lowest first" /><CardBody className="p-0">
        {q.isLoading ? <div className="p-5"><LoadingBlock rows={6} /></div> : q.error ? <div className="p-5"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div> : (
          <Table head={['Product', 'On hand', 'Sold', 'Status', '']}>
            {list.map((p) => <tr key={p.id}><Td><p className="font-medium text-navy">{p.name}</p><p className="text-xs text-slate-500">{p.unit}</p></Td><Td className={p.stock === 0 ? 'font-semibold text-rose-700' : p.stock <= 5 ? 'font-semibold text-amber-700' : ''}>{p.stock === 0 ? 'Out of stock' : p.stock}</Td><Td>{p.soldCount}</Td><Td>{p.active && !p.takenDownAt ? 'Live' : 'Not shown'}</Td><Td>{canOperate && <Button size="sm" variant="secondary" onClick={() => setOpen(p)}>Adjust</Button>}</Td></tr>)}
          </Table>
        )}
      </CardBody></Card>
      {open && <Adjust p={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

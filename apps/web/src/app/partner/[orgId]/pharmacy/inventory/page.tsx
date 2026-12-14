'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PackagePlus } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Select, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useOrg } from '../../org-context';
import { PharmacyTabs, type Product } from '../shared';

type Batch = Product['batches'][number] & { product: string };
type Move = { id: string; kind: string; qty: number; reason: string | null; orderId: string | null; at: string };

function Receive({ orgId, products, onDone }: { orgId: string; products: Product[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ productId: products[0]?.id ?? '', batchNo: '', expiresOn: '', qty: '10' });
  const m = useMutation({ mutationFn: () => api(`/orgs/${orgId}/pharmacy/batches`, { body: { ...f, qty: Number(f.qty) } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['pharmacy-ws', orgId] }); onDone(); } });
  return (
    <div className="grid gap-3">
      <Field label="Medicine" htmlFor="rp"><Select id="rp" value={f.productId} onChange={(e) => setF({ ...f, productId: e.target.value })}>{products.map((p) => <option key={p.id} value={p.id}>{p.medicine.name} {p.medicine.strength} · {p.medicine.packSize}</option>)}</Select></Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Batch no." htmlFor="rb"><Input id="rb" value={f.batchNo} onChange={(e) => setF({ ...f, batchNo: e.target.value.toUpperCase() })} /></Field>
        <Field label="Expiry" htmlFor="re"><Input id="re" type="date" min={new Date().toISOString().slice(0, 10)} value={f.expiresOn} onChange={(e) => setF({ ...f, expiresOn: e.target.value })} /></Field>
        <Field label="Packs" htmlFor="rq"><Input id="rq" type="number" min={1} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field>
      </div>
      {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      <Button variant="accent" disabled={!f.productId || f.batchNo.length < 2 || !f.expiresOn} loading={m.isPending} onClick={() => m.mutate()}>Receive stock</Button>
    </div>
  );
}

function BatchActions({ b, onDone }: { b: Batch; onDone: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<'adjust' | 'recall'>('adjust');
  const [delta, setDelta] = useState('-1');
  const [reason, setReason] = useState('');
  const moves = useQuery({ queryKey: ['pharmacy-ws', 'moves', b.id], queryFn: () => api<Move[]>(`/pharmacy/batches/${b.id}/movements`) });
  const m = useMutation({ mutationFn: () => api(`/pharmacy/batches/${b.id}/${mode}`, { body: mode === 'adjust' ? { delta: Number(delta), reason } : { reason } }), onSuccess: (r: unknown) => { qc.invalidateQueries({ queryKey: ['pharmacy-ws'] }); if (mode === 'adjust') onDone(); else setRecalled(r as { openOrdersWithBatch?: string[] }); } });
  const [recalled, setRecalled] = useState<{ openOrdersWithBatch?: string[] } | null>(null);
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">{b.product} · batch <span className="font-mono">{b.batchNo}</span> · expires {fmtDate(b.expiresOn)} · {b.qtyOnHand} on hand</p>
      {recalled ? <Notice tone="success" title="Batch recalled">It can no longer be sold or packed.{recalled.openOrdersWithBatch?.length ? ` Open orders holding it: ${recalled.openOrdersWithBatch.join(', ')} — decline them so members are refunded.` : ''}</Notice> : (
        <>
          {!b.recalledAt && <div className="flex gap-2"><Button size="sm" variant={mode === 'adjust' ? 'primary' : 'secondary'} onClick={() => setMode('adjust')}>Adjust count</Button><Button size="sm" variant={mode === 'recall' ? 'danger' : 'secondary'} onClick={() => setMode('recall')}>Recall batch</Button></div>}
          {mode === 'adjust' && <Field label="Change (+ or −)" htmlFor="ad"><Input id="ad" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} /></Field>}
          <Field label="Reason" htmlFor="ar" hint={mode === 'recall' ? 'e.g. manufacturer recall notice number' : 'e.g. damaged strip, stock count'}><Input id="ar" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
          <Button variant={mode === 'recall' ? 'danger' : 'accent'} disabled={reason.trim().length < 3 || (mode === 'adjust' && !Number(delta))} loading={m.isPending} onClick={() => m.mutate()}>{mode === 'recall' ? 'Recall this batch' : 'Save adjustment'}</Button>
        </>
      )}
      <div>
        <p className="mb-2 text-sm font-semibold text-navy">Stock movements</p>
        {moves.isLoading ? <LoadingBlock rows={2} /> : <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">{(moves.data ?? []).map((x) => <li key={x.id} className="flex justify-between gap-2"><span>{x.kind.toLowerCase()} {x.qty > 0 ? `+${x.qty}` : x.qty}{x.reason ? ` · ${x.reason}` : ''}</span><span className="text-xs text-slate-500">{fmtDateTime(x.at)}</span></li>)}</ul>}
      </div>
    </div>
  );
}

export default function Inventory() {
  const { org, canOperate } = useOrg();
  const [receiving, setReceiving] = useState(false);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [show, setShow] = useState<'all' | 'expiring' | 'problems'>('all');
  const q = useQuery({ queryKey: ['pharmacy-ws', org.id, 'products'], queryFn: () => api<Product[]>(`/orgs/${org.id}/pharmacy/products`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const batches: Batch[] = q.data!.flatMap((p) => p.batches.map((b) => ({ ...b, product: `${p.medicine.name} ${p.medicine.strength}` })));
  const rows = batches.filter((b) => show === 'all' ? b.qtyOnHand > 0 || !!b.recalledAt : show === 'expiring' ? b.expiringSoon && b.qtyOnHand > 0 && !b.expired : b.expired || !!b.recalledAt || b.shortDated);
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Pharmacy" title="Inventory" description="Stock is tracked by batch and expiry. Orders take the earliest-expiring batch first. Batches within 30 days of expiry, expired or recalled are never sold online." actions={canOperate && q.data!.length > 0 && <Button variant="accent" onClick={() => setReceiving(true)}><PackagePlus className="h-4 w-4" /> Receive stock</Button>} />
      <PharmacyTabs orgId={org.id} />
      <div className="flex flex-wrap gap-2">{(['all', 'expiring', 'problems'] as const).map((s) => <Button key={s} size="sm" variant={show === s ? 'primary' : 'secondary'} onClick={() => setShow(s)}>{s === 'all' ? 'In stock' : s === 'expiring' ? 'Expiring within 90 days' : 'Expired, short-dated or recalled'}</Button>)}</div>
      {!rows.length ? <EmptyState title="No batches here" description={q.data!.length ? 'Receive stock to add a batch.' : 'Add medicines to your catalogue first.'} /> : (
        <Card><CardHeader title={`${rows.length} batch${rows.length === 1 ? '' : 'es'}`} /><CardBody className="p-0">
          <Table head={['Medicine', 'Batch', 'Expiry', 'On hand', 'Status', '']}>
            {rows.sort((a, b) => +new Date(a.expiresOn) - +new Date(b.expiresOn)).map((b) => (
              <tr key={b.id}>
                <Td>{b.product}</Td>
                <Td className="font-mono text-xs">{b.batchNo}</Td>
                <Td className="whitespace-nowrap">{fmtDate(b.expiresOn)}</Td>
                <Td>{b.qtyOnHand}</Td>
                <Td>{b.recalledAt ? <Badge tone="danger">Recalled</Badge> : b.expired ? <Badge tone="danger">Expired</Badge> : b.shortDated ? <Badge tone="warning">Under 30 days · not sold</Badge> : b.expiringSoon ? <Badge tone="gold">Expiring soon</Badge> : <Badge tone="success">Sellable</Badge>}</Td>
                <Td>{canOperate && <Button size="sm" variant="ghost" onClick={() => setBatch(b)}>Manage</Button>}</Td>
              </tr>
            ))}
          </Table>
        </CardBody></Card>
      )}
      <Modal open={receiving} onClose={() => setReceiving(false)} title="Receive stock"><Receive orgId={org.id} products={q.data!} onDone={() => setReceiving(false)} /></Modal>
      <Modal open={!!batch} onClose={() => setBatch(null)} title="Batch">{batch && <BatchActions b={batch} onDone={() => setBatch(null)} />}</Modal>
    </div>
  );
}

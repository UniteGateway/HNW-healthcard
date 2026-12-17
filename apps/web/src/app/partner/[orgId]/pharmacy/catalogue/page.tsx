'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Table, Td } from '@hnw/ui';
import type { DrugSchedule } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { ScheduleBadge, formLabel } from '@/components/pharmacy-ui';
import { useOrg } from '../../org-context';
import { PharmacyTabs, type Product } from '../shared';

type MasterHit = { id: string; name: string; genericName: string; strength: string; form: string; packSize: string; manufacturer: string; schedule: DrugSchedule; mrpPaise: number; listed: boolean; onlineSale: boolean };
const rs = (p: number) => (p / 100).toFixed(2);
const toPaise = (s: string) => Math.round(Number(s) * 100);

function PriceForm({ orgId, medicine, product, onDone }: { orgId: string; medicine: { id: string; name: string; strength: string; mrpPaise: number }; product?: Product; onDone: () => void }) {
  const qc = useQueryClient();
  const [mrp, setMrp] = useState(rs(product?.mrpPaise ?? medicine.mrpPaise));
  const [price, setPrice] = useState(rs(product?.pricePaise ?? medicine.mrpPaise));
  const [active, setActive] = useState(product?.active ?? true);
  const m = useMutation({
    mutationFn: () => api(product ? `/orgs/${orgId}/pharmacy/products/${product.id}` : `/orgs/${orgId}/pharmacy/products`, { method: product ? 'PATCH' : 'POST', body: { medicineId: medicine.id, mrpPaise: toPaise(mrp), pricePaise: toPaise(price), active } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pharmacy-ws', orgId] }); onDone(); },
  });
  return (
    <div className="grid gap-3">
      <p className="font-semibold text-navy">{medicine.name} {medicine.strength}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="MRP on the pack (₹)" htmlFor="mrp" hint={`Catalogue MRP ${formatINR(medicine.mrpPaise)}`}><Input id="mrp" inputMode="decimal" value={mrp} onChange={(e) => setMrp(e.target.value)} /></Field>
        <Field label="Your selling price (₹)" htmlFor="sp" hint="Not above the MRP"><Input id="sp" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" checked={active} onChange={(e) => setActive(e.target.checked)} /> Show to members</label>
      {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      <Button variant="accent" loading={m.isPending} disabled={!(toPaise(price) > 0)} onClick={() => m.mutate()}>{product ? 'Save' : 'Add to my catalogue'}</Button>
      {!product && <p className="text-xs text-slate-500">Then receive stock with a batch number and expiry under Inventory.</p>}
    </div>
  );
}

export default function Catalogue() {
  const { org, canAdmin } = useOrg();
  const [term, setTerm] = useState('');
  const [adding, setAdding] = useState<MasterHit | null>(null);
  const [editing, setEditing] = useState<Product | null>(null);
  const [filter, setFilter] = useState('');
  const products = useQuery({ queryKey: ['pharmacy-ws', org.id, 'products'], queryFn: () => api<Product[]>(`/orgs/${org.id}/pharmacy/products`) });
  const master = useQuery({ queryKey: ['pharmacy-ws', org.id, 'master', term], queryFn: () => api<MasterHit[]>(`/orgs/${org.id}/pharmacy/master?q=${encodeURIComponent(term)}`), enabled: canAdmin && term.length >= 2 });
  const list = (products.data ?? []).filter((p) => !filter || `${p.medicine.name} ${p.medicine.genericName}`.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Pharmacy" title="Catalogue" description="Pick medicines from the HNW master catalogue and set your price. Schedule X medicines can’t be sold online." />
      <PharmacyTabs orgId={org.id} />
      {canAdmin && (
        <div className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-navy-100/60">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" /><Input aria-label="Search the HNW catalogue" className="pl-9" placeholder="Add from the HNW catalogue — type a medicine or salt" value={term} onChange={(e) => setTerm(e.target.value)} /></div>
          {master.data && (
            <ul className="mt-3 max-h-72 divide-y divide-navy-100/60 overflow-y-auto">
              {master.data.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0"><span className="font-medium text-navy">{m.name} {m.strength}</span> <span className="text-sm text-slate-500">{m.genericName} · {formLabel(m.form)} · {m.packSize} · MRP {formatINR(m.mrpPaise)}</span></span>
                  {m.listed ? <Badge tone="success">In your catalogue</Badge> : !m.onlineSale ? <Badge tone="danger">Not sold online</Badge> : <Button size="sm" variant="secondary" onClick={() => setAdding(m)}><Plus className="h-4 w-4" /> Add</Button>}
                </li>
              ))}
              {!master.data.length && <li className="py-2 text-sm text-slate-500">Not in the HNW catalogue. Ask HNW support to add it.</li>}
            </ul>
          )}
        </div>
      )}
      <Input aria-label="Filter my catalogue" placeholder="Filter my catalogue" value={filter} onChange={(e) => setFilter(e.target.value)} className="max-w-sm" />
      {products.isLoading ? <LoadingBlock rows={5} /> : products.error ? <ErrorState error={products.error} /> : !list.length ? <EmptyState title="No medicines listed" description="Search the HNW catalogue above to add your first medicine." /> : (
        <Table head={['Medicine', 'Schedule', 'MRP', 'Price', 'Sellable', 'Status', '']}>
          {list.map((p) => (
            <tr key={p.id}>
              <Td><span className="font-medium text-navy">{p.medicine.name} {p.medicine.strength}</span><p className="text-xs text-slate-500">{p.medicine.genericName} · {p.medicine.packSize}</p></Td>
              <Td><ScheduleBadge schedule={p.medicine.schedule} /></Td>
              <Td className="whitespace-nowrap">{formatINR(p.mrpPaise)}</Td>
              <Td className="whitespace-nowrap font-semibold">{formatINR(p.pricePaise)}</Td>
              <Td>{p.stock}{p.onHand !== p.stock && <p className="text-xs text-slate-500">{p.onHand} on hand</p>}</Td>
              <Td>{p.active ? <Badge tone="success">Live</Badge> : <Badge tone="neutral">Hidden</Badge>}</Td>
              <Td>{canAdmin && <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>Edit</Button>}</Td>
            </tr>
          ))}
        </Table>
      )}
      <Modal open={!!adding} onClose={() => setAdding(null)} title="Add to catalogue">{adding && <PriceForm orgId={org.id} medicine={adding} onDone={() => { setAdding(null); setTerm(''); }} />}</Modal>
      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit price">{editing && <PriceForm orgId={org.id} medicine={editing.medicine} product={editing} onDone={() => setEditing(null)} />}</Modal>
    </div>
  );
}

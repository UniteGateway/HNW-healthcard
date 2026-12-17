'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Stat, Table, Td, Tabs, Textarea } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { couponLabel } from '@/lib/mart';
import { StateBadge, useCan } from '@/components/admin-ui';
import { CouponModal, type CouponRow } from '@/components/coupon-modal';

type Row = { id: string; displayName: string; city: string; state: string; verificationStatus: string; commissionBps: number; ratingAvg: number; ratingCount: number; products: number; takenDown: number; sales30Paise: number; orders30: number; licencesOk: boolean; problems: string[]; fssai: boolean; isDemo: boolean };
type Settings = { defaultCommissionBps: number; shippingFeePaise: number; freeShippingAbovePaise: number; tcsBps: number; tdsBps: number; salesEnabled: boolean };
type Product = { id: string; name: string; brand: string; category: string; pricePaise: number; active: boolean; takenDownAt: string | null; takedownReason: string | null; isDemo: boolean; org: { displayName: string } };
const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 2 : 0)}%`;

function SettingsCard({ edit }: { edit: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'mart', 'settings'], queryFn: () => api<Settings>('/admin/mart/settings') });
  const [f, setF] = useState({ commission: '10', fee: '0', freeAbove: '0', tcs: '0.5', tds: '0.1', salesEnabled: true });
  useEffect(() => { if (q.data) setF({ commission: String(q.data.defaultCommissionBps / 100), fee: String(q.data.shippingFeePaise / 100), freeAbove: String(q.data.freeShippingAbovePaise / 100), tcs: String(q.data.tcsBps / 100), tds: String(q.data.tdsBps / 100), salesEnabled: q.data.salesEnabled }); }, [q.data]);
  const bps = (v: string) => Math.round(Number(v) * 100);
  const m = useMutation({ mutationFn: () => api('/admin/mart/settings', { method: 'PUT', body: { defaultCommissionBps: bps(f.commission), shippingFeePaise: bps(f.fee), freeShippingAbovePaise: bps(f.freeAbove), tcsBps: bps(f.tcs), tdsBps: bps(f.tds), salesEnabled: f.salesEnabled } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'mart'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} />;
  return (
    <Card>
      <CardHeader title="HNWmart settings" description="Platform-wide. A new seller starts at the default commission; each seller can be changed below. TCS and TDS rates must be confirmed by a chartered accountant." />
      <CardBody className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6 sm:items-end">
        <Field label="Default commission %" htmlFor="mc"><Input id="mc" type="number" min={0} max={30} step={0.25} disabled={!edit} value={f.commission} onChange={(e) => setF({ ...f, commission: e.target.value })} /></Field>
        <Field label="Delivery fee (₹)" htmlFor="mf" hint="Per seller parcel; 0 = free"><Input id="mf" type="number" min={0} disabled={!edit} value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} /></Field>
        <Field label="Free above (₹)" htmlFor="ma" hint="0 = no threshold"><Input id="ma" type="number" min={0} disabled={!edit} value={f.freeAbove} onChange={(e) => setF({ ...f, freeAbove: e.target.value })} /></Field>
        <Field label="GST TCS %" htmlFor="mt"><Input id="mt" type="number" min={0} max={2} step={0.05} disabled={!edit} value={f.tcs} onChange={(e) => setF({ ...f, tcs: e.target.value })} /></Field>
        <Field label="TDS 194-O %" htmlFor="md"><Input id="md" type="number" min={0} max={2} step={0.05} disabled={!edit} value={f.tds} onChange={(e) => setF({ ...f, tds: e.target.value })} /></Field>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" disabled={!edit} checked={f.salesEnabled} onChange={(e) => setF({ ...f, salesEnabled: e.target.checked })} /> Orders on</label>
        {m.error && <Notice tone="danger" className="sm:col-span-3 lg:col-span-6">{(m.error as Error).message}</Notice>}
        {m.isSuccess && <Notice tone="success" className="sm:col-span-3 lg:col-span-6">Saved. New carts and orders use these settings; existing orders keep their rates.</Notice>}
        {edit && <div className="sm:col-span-3 lg:col-span-6"><Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save settings</Button></div>}
      </CardBody>
    </Card>
  );
}

function CommissionModal({ row, onClose }: { row: Row; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState(String(row.commissionBps / 100));
  const [reason, setReason] = useState('');
  const m = useMutation({ mutationFn: () => api(`/admin/sellers/${row.id}/commission`, { method: 'PATCH', body: { commissionBps: Math.round(Number(v) * 100), reason } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'mart'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title={`Commission · ${row.displayName}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" disabled={reason.trim().length < 3 || !(Number(v) >= 0 && Number(v) <= 30)} loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="grid gap-3">
        <Field label="Commission %" htmlFor="cv" hint="On the seller’s order value after their coupons. GST is added on the commission."><Input id="cv" type="number" min={0} max={30} step={0.25} value={v} onChange={(e) => setV(e.target.value)} /></Field>
        <Field label="Reason" htmlFor="cr" hint="Recorded in the audit log; the seller is notified"><Textarea id="cr" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <p className="text-xs text-slate-500">Orders already placed keep their rate.</p>
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      </div>
    </Modal>
  );
}

function Products({ edit }: { edit: boolean }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [f, setF] = useState({ q: '', status: '' });
  const [act, setAct] = useState<{ p: Product; restore: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['admin', 'mart', 'products', f], queryFn: () => api<{ total: number; items: Product[] }>(`/admin/mart/products${qs(f)}`) });
  const m = useMutation({ mutationFn: () => api(`/admin/mart/products/${act!.p.id}/${act!.restore ? 'restore' : 'takedown'}`, { body: { reason } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'mart'] }); setAct(null); setReason(''); } });
  return (
    <Card>
      <CardHeader title="Product moderation" description="Take down products that make health claims, break labelling law or aren’t allowed. Sellers are told why and can’t republish until restored." />
      <CardBody className="space-y-4">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setF((o) => ({ ...o, q: text.trim() })); }}>
          <Input aria-label="Search products or sellers" placeholder="Product, brand or seller" value={text} onChange={(e) => setText(e.target.value)} className="min-w-[200px] flex-1" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.status === 'down'} onChange={(e) => setF((o) => ({ ...o, status: e.target.checked ? 'down' : '' }))} /> Taken down only</label>
          <Button type="submit" variant="secondary">Search</Button>
        </form>
        {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.items.length ? <EmptyState title="No products match" /> : (
          <>
            <p className="text-xs text-slate-500">{q.data!.total} products{q.data!.total > 50 ? ', showing 50' : ''}</p>
            <Table head={['Product', 'Seller', 'Category', 'Price', 'Status', '']}>
              {q.data!.items.map((p) => <tr key={p.id}><Td><Link href={`/mart/product-details?id=${p.id}`} className="font-medium text-navy underline">{p.name}</Link><p className="text-xs text-slate-500">{p.brand}{p.isDemo ? ' · sample' : ''}</p></Td><Td>{p.org.displayName}</Td><Td>{p.category}</Td><Td>{formatINR(p.pricePaise)}</Td><Td>{p.takenDownAt ? <Badge tone="danger" title={p.takedownReason ?? ''}>Taken down</Badge> : p.active ? <Badge tone="success">Live</Badge> : <Badge tone="neutral">Hidden by seller</Badge>}</Td><Td>{edit && <Button size="sm" variant={p.takenDownAt ? 'secondary' : 'ghost'} onClick={() => setAct({ p, restore: !!p.takenDownAt })}>{p.takenDownAt ? 'Restore' : 'Take down'}</Button>}</Td></tr>)}
            </Table>
          </>
        )}
      </CardBody>
      {act && (
        <Modal open onClose={() => setAct(null)} title={`${act.restore ? 'Restore' : 'Take down'}: ${act.p.name}`} footer={<><Button variant="ghost" onClick={() => setAct(null)}>Cancel</Button><Button variant={act.restore ? 'accent' : 'danger'} disabled={reason.trim().length < 3} loading={m.isPending} onClick={() => m.mutate()}>{act.restore ? 'Restore' : 'Take down'}</Button></>}>
          {act.p.takedownReason && <p className="mb-2 text-sm text-slate-600">Taken down because: {act.p.takedownReason}</p>}
          <Field label="Reason (shown to the seller)" htmlFor="tr"><Textarea id="tr" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
          {!act.restore && <p className="mt-2 text-xs text-slate-500">The product is removed from every member’s cart. Orders already placed continue.</p>}
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        </Modal>
      )}
    </Card>
  );
}

function HnwCoupons({ edit }: { edit: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'mart', 'coupons'], queryFn: () => api<CouponRow[]>('/admin/mart/coupons') });
  const [open, setOpen] = useState<CouponRow | 'new' | null>(null);
  return (
    <Card>
      <CardHeader title="HNW-funded coupons" description="HNW pays these discounts, so sellers’ earnings are not reduced. Set a total-use budget on every campaign." action={edit && <Button size="sm" variant="accent" onClick={() => setOpen('new')}><Plus className="h-4 w-4" /> New</Button>} />
      <CardBody className="p-0">
        {q.isLoading ? <div className="p-5"><LoadingBlock rows={2} /></div> : !q.data?.length ? <div className="p-5"><EmptyState title="No HNW coupons" /></div> : (
          <Table head={['Code', 'Offer', 'Used / budget', 'Ends', 'Status', '']}>{q.data.map((c) => <tr key={c.id}><Td className="font-mono font-semibold">{c.code}</Td><Td>{couponLabel(c)}<p className="text-xs text-slate-500">{c.title}{c.minOrderPaise ? ` · min ${formatINR(c.minOrderPaise)}` : ''}</p></Td><Td>{c.usedCount} / {c.usageLimit ?? '∞'}</Td><Td>{c.endsAt ? fmtDate(c.endsAt) : '—'}</Td><Td>{c.active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Off</Badge>}</Td><Td>{edit && <Button size="sm" variant="ghost" onClick={() => setOpen(c)}>Edit</Button>}</Td></tr>)}</Table>
        )}
      </CardBody>
      {open && <CouponModal coupon={open === 'new' ? undefined : open} path="/admin/mart/coupons" funder="HNW" onClose={() => setOpen(null)} onSaved={() => qc.invalidateQueries({ queryKey: ['admin', 'mart', 'coupons'] })} />}
    </Card>
  );
}

export default function AdminSellers() {
  const edit = useCan('mart.manage');
  const qc = useQueryClient();
  const [tab, setTab] = useState('sellers');
  const [row, setRow] = useState<Row | null>(null);
  const q = useQuery({ queryKey: ['admin', 'mart', 'sellers'], queryFn: () => api<Row[]>('/admin/sellers') });
  const settle = useMutation({ mutationFn: () => api<{ settled: number; sellerNetPaise: number }>('/admin/mart/settle-due', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'mart'] }) });
  const rows = q.data ?? [];
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Partners" title="HNWmart sellers" description="A seller goes live once their business and GST registration are verified; food sellers also need an FSSAI licence. HNW staff never see member addresses here." actions={<Link href="/mart" className="text-sm font-semibold text-orange-600 hover:underline">Open HNWmart →</Link>} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Sellers" value={rows.length} />
        <Stat label="Live" value={rows.filter((r) => r.verificationStatus === 'VERIFIED' && r.licencesOk).length} accent="green" />
        <Stat label="Products taken down" value={rows.reduce((s, r) => s + r.takenDown, 0)} accent="orange" />
        <Stat label="Sales, 30 days" value={formatINR(rows.reduce((s, r) => s + r.sales30Paise, 0))} accent="gold" />
      </div>
      <SettingsCard edit={edit} />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'sellers', label: 'Sellers' }, { value: 'products', label: 'Products' }, { value: 'coupons', label: 'HNW coupons' }]} />
      {tab === 'sellers' && (
        <>
          {edit && <Card><CardBody className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">Pay sellers for delivered orders whose return window has closed and that have no open return. This will run on a daily schedule once payouts are connected.</p><Button variant="secondary" loading={settle.isPending} onClick={() => settle.mutate()}>Settle due orders</Button>{settle.data && <p className="w-full text-sm text-emerald-700">Settled {settle.data.settled} order{settle.data.settled === 1 ? '' : 's'} · {formatINR(settle.data.sellerNetPaise)} to sellers.</p>}</CardBody></Card>}
          {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} /> : !rows.length ? <EmptyState title="No sellers yet" description="Sellers register from the partner portal." /> : (
            <Table head={['Seller', 'Status', 'Documents', 'Commission', 'Products', 'Rating', 'Sales 30d', '']}>
              {rows.map((r) => (
                <tr key={r.id}>
                  <Td><Link href={`/partner/${r.id}/seller`} className="font-medium text-navy underline">{r.displayName}</Link><p className="text-xs text-slate-500">{r.city}, {r.state}{r.isDemo ? ' · sample' : ''}</p></Td>
                  <Td><StateBadge state={r.verificationStatus} /></Td>
                  <Td>{r.licencesOk ? <Badge tone="success">Valid</Badge> : <Badge tone="danger" title={r.problems.join('; ')}>Needs attention</Badge>}{r.fssai && <Badge tone="info" className="ml-1">FSSAI</Badge>}</Td>
                  <Td className="font-semibold">{pct(r.commissionBps)}</Td>
                  <Td>{r.products}{r.takenDown > 0 && <p className="text-xs text-rose-700">{r.takenDown} taken down</p>}</Td>
                  <Td>{r.ratingCount ? `${r.ratingAvg.toFixed(1)}★ (${r.ratingCount})` : '—'}</Td>
                  <Td className="whitespace-nowrap">{formatINR(r.sales30Paise)}<p className="text-xs text-slate-500">{r.orders30} orders</p></Td>
                  <Td>{edit && <Button size="sm" variant="ghost" onClick={() => setRow(r)}>Commission</Button>}</Td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
      {tab === 'products' && <Products edit={edit} />}
      {tab === 'coupons' && <HnwCoupons edit={edit} />}
      {row && <CommissionModal row={row} onClose={() => setRow(null)} />}
    </div>
  );
}

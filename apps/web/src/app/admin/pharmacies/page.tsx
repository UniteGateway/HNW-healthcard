'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Stat, Table, Td, Textarea } from '@hnw/ui';
import { PHARMACY_ORDER_STATUS_LABEL, type PharmacyOrderStatus, type RxReviewStatus } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime, formatINR } from '@/lib/format';
import { pct } from '@/lib/pharmacy';
import { StateBadge, useCan } from '@/components/admin-ui';

type Row = { id: string; displayName: string; city: string; verificationStatus: string; commissionBps: number; products: number; homeDelivery: boolean; storePickup: boolean; sales30Paise: number; orders30: number; openOrders: number; licencesOk: boolean; problems: string[]; isDemo: boolean };
type Settings = { defaultCommissionBps: number; deliveryFeePaise: number; freeDeliveryAbovePaise: number; salesEnabled: boolean };
type OrderRow = { id: string; code: string; status: PharmacyOrderStatus; rxStatus: RxReviewStatus; mode: string; totalPaise: number; refundedPaise: number; commissionBps: number; createdAt: string; pharmacy: string; items: number; isDemo: boolean };

function SettingsCard({ edit }: { edit: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'pharmacy', 'settings'], queryFn: () => api<Settings>('/admin/pharmacy/settings') });
  const [f, setF] = useState({ commission: '8', fee: '0', freeAbove: '0', salesEnabled: true });
  useEffect(() => { if (q.data) setF({ commission: String(q.data.defaultCommissionBps / 100), fee: String(q.data.deliveryFeePaise / 100), freeAbove: String(q.data.freeDeliveryAbovePaise / 100), salesEnabled: q.data.salesEnabled }); }, [q.data]);
  const m = useMutation({ mutationFn: () => api('/admin/pharmacy/settings', { method: 'PUT', body: { defaultCommissionBps: Math.round(Number(f.commission) * 100), deliveryFeePaise: Math.round(Number(f.fee) * 100), freeDeliveryAbovePaise: Math.round(Number(f.freeAbove) * 100), salesEnabled: f.salesEnabled } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'pharmacy'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} />;
  return (
    <Card>
      <CardHeader title="Pharmacy settings" description="Apply platform-wide. Commission for a new pharmacy starts at the default; each pharmacy can be changed below." />
      <CardBody className="grid gap-4 sm:grid-cols-4 sm:items-end">
        <Field label="Default commission %" htmlFor="dc"><Input id="dc" type="number" min={0} max={30} step={0.25} disabled={!edit} value={f.commission} onChange={(e) => setF({ ...f, commission: e.target.value })} /></Field>
        <Field label="Delivery fee (₹)" htmlFor="df" hint="0 = free delivery"><Input id="df" type="number" min={0} disabled={!edit} value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} /></Field>
        <Field label="Free delivery above (₹)" htmlFor="fa" hint="0 = no threshold"><Input id="fa" type="number" min={0} disabled={!edit} value={f.freeAbove} onChange={(e) => setF({ ...f, freeAbove: e.target.value })} /></Field>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" disabled={!edit} checked={f.salesEnabled} onChange={(e) => setF({ ...f, salesEnabled: e.target.checked })} /> Online medicine orders on</label>
        {m.error && <Notice tone="danger" className="sm:col-span-4">{(m.error as Error).message}</Notice>}
        {m.isSuccess && <Notice tone="success" className="sm:col-span-4">Saved. New carts and orders use these settings.</Notice>}
        {edit && <div className="sm:col-span-4"><Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save settings</Button></div>}
      </CardBody>
    </Card>
  );
}

function CommissionModal({ row, onClose }: { row: Row; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState(String(row.commissionBps / 100));
  const [reason, setReason] = useState('');
  const m = useMutation({ mutationFn: () => api(`/admin/pharmacies/${row.id}/commission`, { method: 'PATCH', body: { commissionBps: Math.round(Number(v) * 100), reason } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'pharmacy'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title={`Commission · ${row.displayName}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" disabled={reason.trim().length < 3 || !(Number(v) >= 0 && Number(v) <= 30)} loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="grid gap-3">
        <Field label="Commission %" htmlFor="cv" hint="On the medicines’ value, after discounts. GST is added on the commission."><Input id="cv" type="number" min={0} max={30} step={0.25} value={v} onChange={(e) => setV(e.target.value)} /></Field>
        <Field label="Reason" htmlFor="cr" hint="Recorded in the audit log and shown to the pharmacy"><Textarea id="cr" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <p className="text-xs text-slate-500">Orders already placed keep the rate they were placed with.</p>
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      </div>
    </Modal>
  );
}

export default function AdminPharmacies() {
  const edit = useCan('pharmacy.manage');
  const canPay = useCan('payments.view');
  const [row, setRow] = useState<Row | null>(null);
  const q = useQuery({ queryKey: ['admin', 'pharmacy', 'list'], queryFn: () => api<Row[]>('/admin/pharmacies') });
  const orders = useQuery({ queryKey: ['admin', 'pharmacy', 'orders'], queryFn: () => api<OrderRow[]>('/admin/pharmacy/orders'), enabled: canPay });
  const rows = q.data ?? [];
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Partners" title="Pharmacies" description="Any licensed pharmacy can join. A pharmacy goes live once its retail drug licence, GST registration and registered pharmacist are verified. HNW staff never see patients or prescriptions here." actions={<Link href="/admin/medicines" className="text-sm font-semibold text-orange-600 hover:underline">Medicine catalogue →</Link>} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Pharmacies" value={rows.length} />
        <Stat label="Live" value={rows.filter((r) => r.verificationStatus === 'VERIFIED' && r.licencesOk).length} accent="green" />
        <Stat label="Orders in progress" value={rows.reduce((s, r) => s + r.openOrders, 0)} accent="orange" />
        <Stat label="Sales, 30 days" value={formatINR(rows.reduce((s, r) => s + r.sales30Paise, 0))} accent="gold" />
      </div>
      <SettingsCard edit={edit} />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} /> : !rows.length ? <EmptyState title="No pharmacies yet" description="Pharmacies register from the partner portal." /> : (
        <Table head={['Pharmacy', 'Status', 'Licences', 'Commission', 'Medicines', 'Sales 30d', 'Open', '']}>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td><Link href={`/partner/${r.id}/pharmacy`} className="font-medium text-navy underline">{r.displayName}</Link><p className="text-xs text-slate-500">{r.city} · {[r.homeDelivery && 'delivery', r.storePickup && 'pickup'].filter(Boolean).join(' · ')}{r.isDemo ? ' · sample' : ''}</p></Td>
              <Td><StateBadge state={r.verificationStatus} /></Td>
              <Td>{r.licencesOk ? <Badge tone="success">Valid</Badge> : <Badge tone="danger" title={r.problems.join('; ')}>Needs attention</Badge>}</Td>
              <Td className="font-semibold">{pct(r.commissionBps)}</Td>
              <Td>{r.products}</Td>
              <Td className="whitespace-nowrap">{formatINR(r.sales30Paise)}<p className="text-xs text-slate-500">{r.orders30} orders</p></Td>
              <Td>{r.openOrders}</Td>
              <Td>{edit && <Button size="sm" variant="ghost" onClick={() => setRow(r)}>Commission</Button>}</Td>
            </tr>
          ))}
        </Table>
      )}
      {canPay && (
        <Card>
          <CardHeader title="Recent pharmacy orders" description="Progress and money only." />
          <CardBody className="p-0">{orders.isLoading ? <div className="p-6"><LoadingBlock rows={3} /></div> : !orders.data?.length ? <div className="p-6"><EmptyState title="No orders yet" /></div> : (
            <Table head={['Order', 'Pharmacy', 'Status', 'Items', 'Total', 'Commission']}>
              {orders.data.slice(0, 20).map((o) => <tr key={o.id}><Td>{o.code}<p className="text-xs text-slate-500">{fmtDateTime(o.createdAt)}</p></Td><Td>{o.pharmacy}</Td><Td>{PHARMACY_ORDER_STATUS_LABEL[o.status]}</Td><Td>{o.items}</Td><Td className="whitespace-nowrap">{formatINR(o.totalPaise)}{o.refundedPaise > 0 && <p className="text-xs text-slate-500">{formatINR(o.refundedPaise)} refunded</p>}</Td><Td>{pct(o.commissionBps)}</Td></tr>)}
            </Table>
          )}</CardBody>
        </Card>
      )}
      {row && <CommissionModal row={row} onClose={() => setRow(null)} />}
    </div>
  );
}

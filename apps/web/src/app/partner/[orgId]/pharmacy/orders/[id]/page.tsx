'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, KeyRound, ShieldCheck, Truck } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Table, Td, Textarea } from '@hnw/ui';
import { DRUG_SCHEDULE_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, formatINR } from '@/lib/format';
import type { Order } from '@/lib/pharmacy';
import { OrderBadge, OrderProgress, OrderTimeline, PriceSummary, RxReviewBadge } from '@/components/pharmacy-ui';
import { useOrg } from '../../../org-context';
import { PharmacyTabs } from '../../shared';

function RxReview({ o, onDone }: { o: Order; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [attest, setAttest] = useState(false);
  const m = useMutation({ mutationFn: (decision: 'APPROVED' | 'REJECTED') => api(`/pharmacy/staff/orders/${o.id}/rx-review`, { body: { decision, note: note || undefined, attest } }), onSuccess: onDone });
  const rx = o.rx!;
  return (
    <Card className="ring-2 ring-orange-200">
      <CardHeader title="Check the prescription" description="As the registered pharmacist, confirm it is valid and matches this order." />
      <CardBody className="space-y-4">
        <div className="grid gap-3 rounded-2xl bg-soft p-4 text-sm sm:grid-cols-2">
          <p><span className="text-slate-500">Source:</span> {rx.source === 'HNW_ERX' ? 'HNW teleconsultation e-prescription' : 'Uploaded by the member'}</p>
          <p><span className="text-slate-500">Code:</span> {rx.code}</p>
          <p><span className="text-slate-500">Doctor:</span> {rx.doctorName}{rx.doctorRegNo ? ` · Reg. ${rx.doctorRegNo}` : ' · registration not given'}</p>
          <p><span className="text-slate-500">Dated:</span> {fmtDate(rx.issuedOn)} {rx.expired && <Badge tone="danger">Expired</Badge>}</p>
          <p className="sm:col-span-2"><span className="text-slate-500">Patient on prescription:</span> {rx.patientName} · <span className="text-slate-500">order for:</span> {o.delivery?.patientName}</p>
        </div>
        {rx.hasFile && <a href={`/api/pharmacy/rx/${rx.id}/file`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-orange-600 hover:underline"><Download className="h-4 w-4" /> Open the uploaded prescription (logged)</a>}
        {rx.erx && (
          <Table head={['Prescribed', 'Dose', 'How often', 'Days']}>
            {rx.erx.items.map((i, n) => <tr key={n}><Td>{i.name} {i.strength}</Td><Td>{i.dose}</Td><Td>{i.frequency}</Td><Td>{i.durationDays}</Td></tr>)}
          </Table>
        )}
        <Field label="Note to the member" htmlFor="rn" hint="Required if you decline. The member sees it."><Textarea id="rn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <label className="flex items-start gap-3 text-sm text-slate-700"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={attest} onChange={(e) => setAttest(e.target.checked)} /> I am the registered pharmacist and I have checked this prescription against the order.</label>
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button variant="accent" disabled={!attest} loading={m.isPending && m.variables === 'APPROVED'} onClick={() => m.mutate('APPROVED')}><ShieldCheck className="h-4 w-4" /> Approve prescription</Button>
          <Button variant="danger" disabled={!attest || note.trim().length < 3} loading={m.isPending && m.variables === 'REJECTED'} onClick={() => m.mutate('REJECTED')}>Decline and refund</Button>
        </div>
      </CardBody>
    </Card>
  );
}

export default function StaffOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { org, canOperate } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pharmacy-ws', 'order', id], queryFn: () => api<Order>(`/pharmacy/staff/orders/${id}`) });
  const done = () => { qc.invalidateQueries({ queryKey: ['pharmacy-ws'] }); };
  const act = useMutation({ mutationFn: ({ path, body }: { path: string; body?: unknown }) => api(`/pharmacy/staff/orders/${id}/${path}`, { body: body ?? {} }), onSuccess: () => { done(); setRider(null); setReject(false); setOtp(''); } });
  const [rider, setRider] = useState<{ riderName: string; riderPhone: string } | null>(null);
  const [reject, setReject] = useState(false);
  const [reason, setReason] = useState('');
  const [otp, setOtp] = useState('');
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data!;
  const canReject = ['PLACED', 'CONFIRMED', 'PACKED'].includes(o.status);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={<Link href={`/partner/${org.id}/pharmacy/orders`} className="hover:underline">← Orders</Link>} title={o.code} description={`Placed ${fmtDateTime(o.createdAt)} · ${o.mode === 'STORE_PICKUP' ? 'store pickup' : 'home delivery'}`} actions={<div className="flex flex-wrap gap-2"><OrderBadge status={o.status} /><RxReviewBadge status={o.rxStatus} />{o.isDemo && <Badge tone="neutral">Sample</Badge>}</div>} />
      <PharmacyTabs orgId={org.id} />
      <OrderProgress order={o} />
      {o.status === 'PLACED' && o.rxStatus === 'PENDING' && o.rx && (o.iAmPharmacist ? <RxReview o={o} onDone={done} /> : <Notice tone="warning" title="Waiting for the pharmacist">Only your registered pharmacist, signed in with their own account, can check this prescription.</Notice>)}
      {act.error && <Notice tone="danger">{(act.error as Error).message}</Notice>}
      {canOperate && (
        <div className="flex flex-wrap gap-2">
          {o.status === 'PLACED' && o.rxStatus !== 'PENDING' && <Button variant="accent" loading={act.isPending} onClick={() => act.mutate({ path: 'accept' })}>Accept order</Button>}
          {o.status === 'CONFIRMED' && <Button variant="accent" loading={act.isPending} onClick={() => act.mutate({ path: 'pack' })}>Mark as packed</Button>}
          {o.status === 'PACKED' && (o.mode === 'HOME_DELIVERY'
            ? <Button variant="accent" onClick={() => setRider({ riderName: '', riderPhone: '' })}><Truck className="h-4 w-4" /> Assign delivery person</Button>
            : <Button variant="accent" loading={act.isPending} onClick={() => act.mutate({ path: 'dispatch' })}>Ready for pickup</Button>)}
          {canReject && <Button variant="secondary" onClick={() => setReject(true)}>Decline order</Button>}
        </div>
      )}
      {canOperate && (o.status === 'OUT_FOR_DELIVERY' || o.status === 'READY_FOR_PICKUP') && (
        <Card>
          <CardHeader title="Hand over" description="Ask the member for their 4-digit code when they have the medicines." />
          <CardBody>
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); act.mutate({ path: 'handover', body: { otp } }); }}>
              <Field label="Member’s code" htmlFor="otp"><Input id="otp" inputMode="numeric" maxLength={4} className="w-32 text-center text-lg tracking-[0.4em]" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} /></Field>
              <Button type="submit" variant="accent" disabled={otp.length !== 4} loading={act.isPending}><KeyRound className="h-4 w-4" /> Confirm delivered</Button>
            </form>
          </CardBody>
        </Card>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px] [&>*]:min-w-0">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Items to pick" description="Batches were reserved first-expiry-first-out." />
            <CardBody className="p-0">
              <Table head={['Medicine', 'Schedule', 'Qty', 'Batches', 'Amount']}>
                {o.items.map((i) => (
                  <tr key={i.id}>
                    <Td><span className="font-medium text-navy">{i.name} {i.strength}</span><p className="text-xs text-slate-500">{i.packSize}</p></Td>
                    <Td><Badge tone={i.rxRequired ? 'warning' : 'neutral'}>{DRUG_SCHEDULE_LABEL[i.schedule]}</Badge></Td>
                    <Td>{i.qty}{i.returnedQty > 0 && <p className="text-xs text-slate-500">{i.returnedQty} returned</p>}</Td>
                    <Td className="font-mono text-xs">{i.batches.map((b) => `${b.batchNo} ×${b.qty} (exp ${fmtDate(b.expiresOn)})`).join(', ')}</Td>
                    <Td className="whitespace-nowrap">{formatINR(i.lineTotalPaise)}</Td>
                  </tr>
                ))}
              </Table>
            </CardBody>
          </Card>
          <Card><CardHeader title="History" /><CardBody><OrderTimeline events={o.events} /></CardBody></Card>
        </div>
        <aside className="space-y-4">
          <Card><CardBody className="space-y-3 text-sm">
            <p className="font-semibold text-navy">{o.mode === 'STORE_PICKUP' ? 'Pickup by' : 'Deliver to'}</p>
            {o.delivery ? <div className="text-slate-700"><p>{o.delivery.patientName} · {o.delivery.phone}</p>{o.delivery.line1 && <p>{o.delivery.line1}{o.delivery.line2 ? `, ${o.delivery.line2}` : ''}{o.delivery.landmark ? ` (near ${o.delivery.landmark})` : ''}</p>}{o.delivery.city && <p>{o.delivery.city} {o.delivery.pincode}</p>}{o.delivery.notes && <p className="mt-1 text-slate-500">Note: {o.delivery.notes}</p>}</div> : <p className="text-slate-500">Restricted — HNW support can’t see patient details.</p>}
            {o.rider && <p className="flex items-center gap-2"><Truck className="h-4 w-4 text-orange" /> {o.rider.name} · {o.rider.phone}</p>}
            {o.rx && <p className="flex items-center gap-2"><FileText className="h-4 w-4 text-orange" /> {o.rx.code}</p>}
            {o.rxNote && <p className="text-slate-600">Pharmacist: “{o.rxNote}”</p>}
          </CardBody></Card>
          <Card><CardBody><PriceSummary t={o} refunded={o.refundedPaise} /></CardBody></Card>
          <p className="text-xs text-slate-500">Viewing this order is recorded in your patient access log.</p>
        </aside>
      </div>
      <Modal open={!!rider} onClose={() => setRider(null)} title="Assign delivery person" footer={<><Button variant="ghost" onClick={() => setRider(null)}>Cancel</Button><Button variant="accent" disabled={!rider || rider.riderName.trim().length < 2 || !/^[6-9]\d{9}$/.test(rider.riderPhone)} loading={act.isPending} onClick={() => act.mutate({ path: 'dispatch', body: rider })}>Send out</Button></>}>
        {rider && <div className="grid gap-3">
          <Field label="Name" htmlFor="rnm" required><Input id="rnm" value={rider.riderName} onChange={(e) => setRider({ ...rider, riderName: e.target.value })} /></Field>
          <Field label="Mobile" htmlFor="rph" required hint="Shared with the member for this delivery"><Input id="rph" inputMode="tel" maxLength={10} value={rider.riderPhone} onChange={(e) => setRider({ ...rider, riderPhone: e.target.value.replace(/\D/g, '') })} /></Field>
        </div>}
      </Modal>
      <Modal open={reject} onClose={() => setReject(false)} title="Decline this order?" footer={<><Button variant="ghost" onClick={() => setReject(false)}>Keep</Button><Button variant="danger" disabled={reason.trim().length < 3} loading={act.isPending} onClick={() => act.mutate({ path: 'reject', body: { reason } })}>Decline and refund</Button></>}>
        <p className="mb-3 text-sm text-slate-600">The member is refunded in full and the stock goes back on your shelf.</p>
        <Textarea aria-label="Reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Out of stock after a recall" />
      </Modal>
    </div>
  );
}

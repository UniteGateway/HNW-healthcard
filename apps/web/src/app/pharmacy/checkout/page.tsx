'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileCheck2, ShoppingCart, Store, Truck } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Textarea, buttonClass, cn } from '@hnw/ui';
import type { DeliveryMode } from '@hnw/validation';
import { ApiError, api } from '@/lib/api';
import { RequireAuth, type Me } from '@/lib/session';
import { fmtDate, formatINR } from '@/lib/format';
import { useCart, useMyRx, type Order } from '@/lib/pharmacy';
import { AddressBook } from '@/components/address-book';
import { DeliveryNote, PharmacyShell, PriceSummary, TestModePay } from '@/components/pharmacy-ui';

function Checkout({ me }: { me: Me }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [mode, setMode] = useState<DeliveryMode>('HOME_DELIVERY');
  const cart = useCart(true, mode);
  const rx = useMyRx(true);
  const [addressId, setAddressId] = useState<string>();
  const addrs = useQuery({ queryKey: ['addresses'], queryFn: () => api<Array<{ id: string; isDefault: boolean }>>('/me/addresses') });
  useEffect(() => { if (!addressId && addrs.data?.length) setAddressId((addrs.data.find((a) => a.isDefault) ?? addrs.data[0]).id); }, [addrs.data, addressId]);
  const [patientName, setPatientName] = useState(me.name);
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [rxId, setRxId] = useState<string>();
  const [consent, setConsent] = useState(false);
  const key = useMemo(() => `px-${me.id.slice(-6)}-${Date.now()}`, [me.id]);
  const place = useMutation({
    mutationFn: () => api<Order>('/pharmacy/orders', { body: { mode, addressId: mode === 'HOME_DELIVERY' ? addressId : undefined, patientName, phone, rxId, rxConsent: rxId ? consent : undefined, notes: notes || undefined, idempotencyKey: key } }),
    onSuccess: (o) => { qc.invalidateQueries({ queryKey: ['pharmacy'] }); router.push(`/pharmacy/delivery-tracking?order=${o.id}&placed=1`); },
  });
  if (cart.isLoading) return <LoadingBlock rows={6} />;
  if (cart.error) return <ErrorState error={cart.error} onRetry={() => cart.refetch()} />;
  const c = cart.data!;
  if (!c.lines.length) return <EmptyState icon={<ShoppingCart className="h-8 w-8" />} title="Your cart is empty" action={<Link href="/pharmacy/medicine-search" className={buttonClass({})}>Search medicines</Link>} />;
  const usable = (rx.data ?? []).filter((r) => !r.expired);
  const err = place.error as ApiError | null;
  const ready = (mode === 'STORE_PICKUP' || !!addressId) && patientName.trim().length >= 2 && /^[6-9]\d{9}$/.test(phone.replace(/^(\+?91[- ]?)/, '')) && (!c.rxRequired || (rxId && consent)) && !c.problems.length && c.salesEnabled;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px] [&>*]:min-w-0">
      <div className="space-y-6">
        <Card>
          <CardHeader title="1. Delivery or pickup" description={`From ${c.org!.displayName}, ${c.org!.city}`} />
          <CardBody className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="How to receive the order">
              {([['HOME_DELIVERY', 'Home delivery', c.org!.deliveryEstimate ? `Estimate: ${c.org!.deliveryEstimate}` : 'By the pharmacy’s own delivery person', Truck, c.org!.homeDelivery], ['STORE_PICKUP', 'Store pickup', c.org!.addressLine, Store, c.org!.storePickup]] as const).map(([v, label, hint, Icon, ok]) => (
                <button key={v} type="button" role="radio" aria-checked={mode === v} disabled={!ok} onClick={() => setMode(v)} className={cn('flex items-start gap-3 rounded-2xl p-4 text-left ring-1 transition disabled:opacity-40', mode === v ? 'bg-navy text-white ring-navy' : 'bg-white ring-navy-100 hover:bg-soft')}>
                  <Icon className="mt-0.5 h-5 w-5 shrink-0" /><span><span className="block font-semibold">{label}</span><span className={cn('text-sm', mode === v ? 'text-white/70' : 'text-slate-500')}>{ok ? hint : 'Not offered by this pharmacy'}</span></span>
                </button>
              ))}
            </div>
            {mode === 'HOME_DELIVERY' && (
              <div>
                <p className="mb-2 text-sm font-medium text-navy">Deliver to</p>
                <AddressBook selected={addressId} onSelect={setAddressId} />
                {c.org!.servicePincodes.length > 0 && <p className="mt-2 text-xs text-slate-500">This pharmacy delivers to {c.org!.servicePincodes.join(', ')}.</p>}
              </div>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="2. Patient" description="The pharmacist checks the prescription is for this person." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Patient name" htmlFor="pn" required><Input id="pn" value={patientName} onChange={(e) => setPatientName(e.target.value)} /></Field>
            <Field label="Mobile for delivery" htmlFor="ph" required hint="The delivery person calls this number"><Input id="ph" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile" /></Field>
            <Field label="Note for the pharmacy" htmlFor="nt" className="sm:col-span-2"><Textarea id="nt" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional, e.g. call before delivery" /></Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={`3. Prescription${c.rxRequired ? '' : ' (optional)'}`} description={c.rxRequired ? 'Your cart has prescription medicines. Choose a valid prescription.' : 'Not needed for these medicines.'} />
          <CardBody className="space-y-3">
            {rx.isLoading ? <LoadingBlock rows={2} /> : !usable.length ? (
              <Notice tone={c.rxRequired ? 'warning' : 'info'}>You have no valid prescriptions saved. <Link href="/pharmacy/prescription-upload?next=/pharmacy/checkout" className="font-semibold underline">Upload one or add an HNW e-prescription</Link>, or <Link href="/telemedicine" className="font-semibold underline">consult an HNW doctor</Link>.</Notice>
            ) : (
              <div className="grid gap-2">
                {usable.map((r) => (
                  <label key={r.id} className={cn('flex cursor-pointer items-start gap-3 rounded-2xl p-4 ring-1', rxId === r.id ? 'bg-orange-50 ring-orange-300' : 'bg-white ring-navy-100 hover:bg-soft')}>
                    <input type="radio" name="rx" className="mt-1 h-4 w-4 accent-orange" checked={rxId === r.id} onChange={() => setRxId(r.id)} />
                    <span className="min-w-0"><span className="block font-semibold text-navy">{r.source === 'HNW_ERX' ? 'HNW e-prescription' : 'Uploaded prescription'} · {r.code}</span><span className="text-sm text-slate-600">Dr {r.doctorName.replace(/^Dr\.?\s*/i, '')} · for {r.patientName} · {fmtDate(r.issuedOn)}{r.erx ? ` · ${r.erx.items.map((i) => i.name).join(', ')}` : ''}</span></span>
                  </label>
                ))}
                {rxId && !c.rxRequired && <Button variant="ghost" size="sm" onClick={() => { setRxId(undefined); setConsent(false); }}>Don’t attach</Button>}
                <Link href="/pharmacy/prescription-upload?next=/pharmacy/checkout" className="text-sm font-medium text-orange-600 hover:underline">+ Add another prescription</Link>
              </div>
            )}
            {rxId && (
              <label className="flex items-start gap-3 rounded-2xl bg-soft p-4 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>I agree to share this prescription with {c.org!.displayName}’s registered pharmacist to check and dispense my order. They keep a record as the law requires.</span>
              </label>
            )}
          </CardBody>
        </Card>
      </div>
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <Card><CardBody className="space-y-4">
          <p className="font-semibold text-navy">{c.lines.length} medicine{c.lines.length === 1 ? '' : 's'}</p>
          <ul className="space-y-1 text-sm text-slate-600">{c.lines.map((l) => <li key={l.productId} className="flex justify-between gap-2"><span className="truncate">{l.medicine.name} {l.medicine.strength} × {l.qty}</span></li>)}</ul>
          <PriceSummary t={c.totals} />
          {c.rxRequired && <p className="flex items-start gap-2 text-xs text-slate-600"><FileCheck2 className="h-4 w-4 shrink-0 text-orange" /> If the pharmacist can’t accept the prescription, you get a full refund.</p>}
          {err && <Notice tone="danger">{err.message}</Notice>}
          <Button variant="accent" className="w-full" disabled={!ready} loading={place.isPending} onClick={() => place.mutate()}>Pay {formatINR(c.totals.totalPaise)} and place order</Button>
          <TestModePay />
          <DeliveryNote />
        </CardBody></Card>
      </aside>
    </div>
  );
}
export default function CheckoutPage() {
  return <PharmacyShell title="Checkout"><RequireAuth>{(me) => <Checkout me={me} />}</RequireAuth></PharmacyShell>;
}

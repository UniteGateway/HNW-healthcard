'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Circle, Clock, MapPin, Phone, Pill, ShieldCheck, ShoppingCart, Store as StoreIcon, Truck } from 'lucide-react';
import { Badge, Button, Modal, Notice, cn } from '@hnw/ui';
import { MEDICINE_FORM_LABEL, PHARMACY_ORDER_STATUS_LABEL, type DrugSchedule, type MedicineForm, type PharmacyOrderStatus, type RxReviewStatus } from '@hnw/validation';
import { ApiError, api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { formatINR, fmtDateTime } from '@/lib/format';
import { ORDER_TONE, RXR_LABEL, RXR_TONE, useCart, type Cart, type Order, type Store } from '@/lib/pharmacy';

export function ScheduleBadge({ schedule }: { schedule: DrugSchedule }) {
  if (schedule === 'X') return <Badge tone="danger">Not sold online</Badge>;
  if (schedule === 'H1') return <Badge tone="warning">Rx · Schedule H1</Badge>;
  if (schedule === 'H') return <Badge tone="warning">Prescription needed</Badge>;
  if (schedule === 'G') return <Badge tone="info">Use under medical advice</Badge>;
  return <Badge tone="success">No prescription needed</Badge>;
}
export const OrderBadge = ({ status }: { status: PharmacyOrderStatus }) => <Badge tone={ORDER_TONE[status]}>{PHARMACY_ORDER_STATUS_LABEL[status]}</Badge>;
export const RxReviewBadge = ({ status }: { status: RxReviewStatus }) => (status === 'NOT_REQUIRED' ? null : <Badge tone={RXR_TONE[status]}>{RXR_LABEL[status]}</Badge>);
export const formLabel = (f: string) => MEDICINE_FORM_LABEL[f as MedicineForm] ?? f;

export function PharmacySafety({ compact }: { compact?: boolean }) {
  return (
    <Notice tone="info" title={compact ? undefined : 'Safe medicines, checked by a pharmacist'}>
      Prescription medicines are sent only after the pharmacy’s registered pharmacist checks your prescription — from an HNW doctor or any registered doctor. Schedule X and narcotic medicines are never sold online. For an emergency call <a href="tel:112" className="font-semibold underline">112</a> or <a href="tel:108" className="font-semibold underline">108</a>.
    </Notice>
  );
}

const NAV: Array<[string, string]> = [
  ['/pharmacy', 'Home'],
  ['/pharmacy/medicine-search', 'Search'],
  ['/pharmacy/nearby-pharmacies', 'Pharmacies'],
  ['/pharmacy/prescription-upload', 'Prescriptions'],
  ['/pharmacy/order-history', 'Orders'],
  ['/pharmacy/refill-reminder', 'Refills'],
  ['/pharmacy/pharmacist-request', 'Ask a pharmacist'],
  ['/pharmacy/discount-eligibility', 'Offers'],
];
export function PharmacyNav() {
  const path = usePathname();
  const me = useMe().data;
  const cart = useCart(!!me);
  const n = cart.data?.lines.reduce((s, l) => s + l.qty, 0) ?? 0;
  return (
    <div className="flex items-center gap-2">
      <nav aria-label="Pharmacy" className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-full bg-navy-50 p-1">
        {NAV.map(([href, label]) => {
          const active = href === '/pharmacy' ? path === href : path.startsWith(href);
          return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-4 py-2 text-sm font-medium transition', active ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy')}>{label}</Link>;
        })}
      </nav>
      <Link href="/pharmacy/cart" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-orange text-white shadow-card hover:bg-orange-600" aria-label={`Cart, ${n} item${n === 1 ? '' : 's'}`}>
        <ShoppingCart className="h-5 w-5" />
        {n > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-navy px-1 text-[11px] font-bold">{n}</span>}
      </Link>
    </div>
  );
}

export function PharmacyShell({ title, eyebrow = 'Pharmacy', description, children, actions }: { title: ReactNode; eyebrow?: ReactNode; description?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <PharmacyNav />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-600">{eyebrow}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-slate-600">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

/** Adds to cart. If the cart holds another pharmacy's medicines, asks before replacing them. */
export function AddToCart({ productId, label = 'Add to cart', qty = 1, className, size = 'md' }: { productId: string; label?: string; qty?: number; className?: string; size?: 'sm' | 'md' }) {
  const me = useMe().data;
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const [ask, setAsk] = useState(false);
  const [done, setDone] = useState(false);
  const m = useMutation({
    mutationFn: (replaceCart: boolean) => api<Cart>('/pharmacy/cart', { body: { productId, qty, replaceCart } }),
    onSuccess: (c) => { qc.setQueryData(['pharmacy', 'cart', 'HOME_DELIVERY'], c); qc.invalidateQueries({ queryKey: ['pharmacy', 'cart'] }); setAsk(false); setDone(true); setTimeout(() => setDone(false), 2500); },
    onError: (e) => { if (e instanceof ApiError && e.body.code === 'DIFFERENT_PHARMACY') setAsk(true); },
  });
  const err = m.error && !(m.error instanceof ApiError && m.error.body.code === 'DIFFERENT_PHARMACY') ? (m.error as Error).message : null;
  return (
    <>
      <Button size={size} variant={done ? 'secondary' : 'accent'} className={className} disabled={m.isPending} onClick={() => (me ? m.mutate(false) : router.push(`/login?next=${encodeURIComponent(path)}`))}>
        {done ? <><CheckCircle2 className="h-4 w-4" /> Added</> : <><ShoppingCart className="h-4 w-4" /> {label}</>}
      </Button>
      {err && <p role="alert" className="mt-1 text-xs text-rose-700">{err}</p>}
      <Modal open={ask} onClose={() => setAsk(false)} title="Start a new cart?" footer={<><Button variant="ghost" onClick={() => setAsk(false)}>Keep my cart</Button><Button variant="accent" disabled={m.isPending} onClick={() => m.mutate(true)}>Replace cart</Button></>}>
        <p className="text-sm text-slate-600">Your cart has medicines from another pharmacy. Each order comes from one pharmacy, so the licensed pharmacist there can check everything together.</p>
      </Modal>
    </>
  );
}

export function MedicineTile({ m, href }: { m: { id: string; name: string; genericName: string; strength: string; packSize: string; form: string; schedule: DrugSchedule; fromPaise: number | null; mrpPaise: number; pharmacies: number; isDemo?: boolean }; href?: string }) {
  return (
    <Link href={href ?? `/pharmacy/product-details?id=${m.id}`} className="group flex flex-col rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
      <div className="flex items-start justify-between gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange-600 transition group-hover:bg-orange group-hover:text-white"><Pill className="h-5 w-5" aria-hidden /></span>
        <ScheduleBadge schedule={m.schedule} />
      </div>
      <p className="mt-3 font-semibold text-navy">{m.name} {m.strength}</p>
      <p className="text-sm text-slate-500">{m.genericName} · {formLabel(m.form)} · {m.packSize}</p>
      <div className="mt-auto flex items-end justify-between pt-4">
        {m.fromPaise !== null ? (
          <span><span className="text-xs text-slate-500">from </span><span className="text-lg font-semibold text-navy">{formatINR(m.fromPaise)}</span>{m.fromPaise < m.mrpPaise && <span className="ml-1 text-xs text-slate-400 line-through">{formatINR(m.mrpPaise)}</span>}</span>
        ) : <span className="text-sm text-slate-500">{m.schedule === 'X' ? 'Ask at a pharmacy' : 'Out of stock nearby'}</span>}
        <span className="text-xs text-slate-500">{m.pharmacies ? `${m.pharmacies} pharmac${m.pharmacies === 1 ? 'y' : 'ies'}` : ''}</span>
      </div>
      {m.isDemo && <span className="mt-2 text-[11px] text-slate-400">Sample catalogue entry</span>}
    </Link>
  );
}

const STEPS: Array<{ key: string; label: string; done: (o: Order) => boolean }> = [
  { key: 'placed', label: 'Placed & paid', done: () => true },
  { key: 'rx', label: 'Prescription checked', done: (o) => o.rxStatus === 'APPROVED' || o.rxStatus === 'NOT_REQUIRED' && !!o.confirmedAt },
  { key: 'confirmed', label: 'Accepted', done: (o) => !!o.confirmedAt },
  { key: 'packed', label: 'Packed', done: (o) => !!o.packedAt },
  { key: 'out', label: 'On the way', done: (o) => !!o.dispatchedAt },
  { key: 'delivered', label: 'Delivered', done: (o) => !!o.deliveredAt },
];
export function OrderProgress({ order }: { order: Order }) {
  if (order.status === 'CANCELLED' || order.status === 'REJECTED') {
    return <Notice tone={order.status === 'REJECTED' ? 'danger' : 'info'} title={order.status === 'REJECTED' ? 'The pharmacy could not accept this order' : 'Cancelled'}>{order.cancelReason} {order.refundedPaise > 0 && <>· {formatINR(order.refundedPaise)} refunded to your payment method.</>}</Notice>;
  }
  const steps = STEPS.filter((s) => s.key !== 'rx' || order.rxStatus !== 'NOT_REQUIRED').map((s) => s.key === 'out' && order.mode === 'STORE_PICKUP' ? { ...s, label: 'Ready for pickup' } : s.key === 'delivered' && order.mode === 'STORE_PICKUP' ? { ...s, label: 'Collected' } : s);
  return (
    <ol className="grid gap-2 sm:grid-cols-6" aria-label="Order progress">
      {steps.map((s) => {
        const d = s.done(order);
        return (
          <li key={s.key} className={cn('flex items-center gap-2 rounded-2xl px-3 py-2 text-sm sm:flex-col sm:text-center', d ? 'bg-emerald-50 text-emerald-800' : 'bg-soft text-slate-500')}>
            {d ? <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden /> : <Circle className="h-5 w-5 shrink-0" aria-hidden />}
            <span>{s.label}<span className="sr-only">{d ? ' (done)' : ' (pending)'}</span></span>
          </li>
        );
      })}
    </ol>
  );
}

export function OrderTimeline({ events }: { events: Order['events'] }) {
  return (
    <ol className="space-y-3">
      {events.slice().reverse().map((e, i) => (
        <li key={i} className="flex gap-3">
          <span className={cn('mt-1 h-2.5 w-2.5 shrink-0 rounded-full', i === 0 ? 'bg-orange' : 'bg-navy-200')} aria-hidden />
          <div><p className="text-sm font-medium text-navy">{e.label}</p>{e.note && <p className="text-xs text-slate-600">{e.note}</p>}<p className="text-xs text-slate-400">{fmtDateTime(e.at)}</p></div>
        </li>
      ))}
    </ol>
  );
}

export function PriceSummary({ t, refunded }: { t: { grossPaise: number; discountPaise: number; deliveryFeePaise: number; totalPaise: number }; refunded?: number }) {
  return (
    <dl className="space-y-1.5 text-sm">
      <div className="flex justify-between"><dt className="text-slate-600">Medicines</dt><dd>{formatINR(t.grossPaise)}</dd></div>
      {t.discountPaise > 0 && <div className="flex justify-between text-emerald-700"><dt>Pharmacy offer</dt><dd>−{formatINR(t.discountPaise)}</dd></div>}
      <div className="flex justify-between"><dt className="text-slate-600">Delivery</dt><dd>{t.deliveryFeePaise ? formatINR(t.deliveryFeePaise) : <span className="font-medium text-emerald-700">Free</span>}</dd></div>
      <div className="flex justify-between border-t border-navy-100 pt-2 text-base font-semibold text-navy"><dt>Total</dt><dd>{formatINR(t.totalPaise)}</dd></div>
      {!!refunded && <div className="flex justify-between text-emerald-700"><dt>Refunded</dt><dd>{formatINR(refunded)}</dd></div>}
    </dl>
  );
}

export function TestModePay() {
  return <p className="flex items-center gap-1.5 text-xs text-slate-500"><ShieldCheck className="h-3.5 w-3.5" /> Payments run in test mode — no real money moves.</p>;
}
export function DeliveryNote() {
  return <p className="flex items-center gap-1.5 text-xs text-slate-500"><Truck className="h-3.5 w-3.5" /> Delivery times are the pharmacy’s estimate, not a guarantee.</p>;
}
export function ShortWarning({ children }: { children: ReactNode }) {
  return <p className="flex items-center gap-1.5 text-sm text-amber-800"><AlertTriangle className="h-4 w-4" /> {children}</p>;
}

export function StoreCard({ s }: { s: Store }) {
  return (
    <Link href={`/pharmacy/stores/${s.id}`} className="group flex flex-col rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white"><StoreIcon className="h-6 w-6" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-navy">{s.displayName}</p>
          <p className="flex items-center gap-1 text-sm text-slate-600"><MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{s.addressLine}, {s.city} {s.pincode}</span></p>
        </div>
        {s.deliversHere === true && <Badge tone="success">Delivers to you</Badge>}
        {s.deliversHere === false && <Badge tone="neutral">Pickup only for you</Badge>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {s.homeDelivery && <Badge tone="info"><Truck className="mr-1 inline h-3 w-3" />Home delivery</Badge>}
        {s.storePickup && <Badge tone="neutral">Store pickup</Badge>}
        <Badge tone="gold">Licence verified</Badge>
      </div>
      <div className="mt-3 grid gap-1 text-sm text-slate-600">
        {s.openingHours && <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {s.openingHours}</span>}
        {s.deliveryEstimate && <span className="flex items-center gap-1.5"><Truck className="h-3.5 w-3.5" /> Estimate: {s.deliveryEstimate.toLowerCase()}</span>}
        <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" /> {s.contactPhone}</span>
      </div>
      <p className="mt-auto pt-3 text-xs text-slate-500">{s.products} medicines listed{s.isDemo ? ' · Sample pharmacy' : ''}</p>
    </Link>
  );
}


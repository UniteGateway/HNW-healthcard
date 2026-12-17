'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BellRing, FileUp, MessageCircleQuestion, Package, Percent, Pill, Search, Store, Truck } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { PHARMACY_ACTIVE, PHARMACY_ORDER_STATUS_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { pct, useMyOrders, type Discount, type MedicineHit, type Store as StoreT } from '@/lib/pharmacy';
import { MedicineTile, PharmacyNav, PharmacySafety } from '@/components/pharmacy-ui';
import { GlassStat, IMG, PageHero } from '@/components/visuals';

const POPULAR = ['Paracetamol', 'Cetirizine', 'Metformin', 'Vitamin D', 'ORS', 'Pantoprazole'];

export default function PharmacyHome() {
  const me = useMe().data;
  const cats = useQuery({ queryKey: ['pharmacy', 'categories'], queryFn: () => api<Array<{ category: string; count: number }>>('/pharmacy/categories') });
  const meds = useQuery({ queryKey: ['pharmacy', 'medicines', 'home'], queryFn: () => api<{ total: number; items: MedicineHit[] }>('/pharmacy/medicines') });
  const stores = useQuery({ queryKey: ['pharmacy', 'stores', ''], queryFn: () => api<StoreT[]>('/pharmacy/stores') });
  const offers = useQuery({ queryKey: ['pharmacy', 'offers', ''], queryFn: () => api<Discount[]>('/pharmacy/offers') });
  const orders = useMyOrders(!!me);
  const active = (orders.data ?? []).filter((o) => PHARMACY_ACTIVE.includes(o.status));
  const go = (href: string) => (me ? href : `/login?next=${encodeURIComponent(href)}`);
  const featured = (meds.data?.items ?? []).filter((m) => m.fromPaise !== null).slice(0, 8);
  return (
    <>
      <PageHero image={IMG.pharmacy} eyebrow="HNW Pharmacy" title="Medicines from licensed pharmacies near you" description="Search medicines, compare prices and brands, and order from a verified pharmacy. Prescription medicines are checked by the pharmacy’s registered pharmacist before they are sent." priority>
        <form action="/pharmacy/medicine-search" className="grid gap-2 rounded-3xl bg-white/95 p-2 shadow-lift sm:grid-cols-[1fr_auto]">
          <input name="q" aria-label="Search medicines" placeholder="Search a medicine or salt, e.g. paracetamol" className="rounded-2xl bg-transparent px-4 py-3 text-navy outline-none placeholder:text-slate-400" />
          <button className={buttonClass({ variant: 'accent' })}><Search className="h-4 w-4" /> Search</button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2">{POPULAR.map((p) => <Link key={p} href={`/pharmacy/medicine-search?q=${encodeURIComponent(p)}`} className="rounded-full bg-white/10 px-3 py-1 text-xs text-white ring-1 ring-white/30 hover:bg-white/20">{p}</Link>)}</div>
        <div className="mt-6 flex flex-wrap gap-3">
          <GlassStat value={stores.data?.length ?? '—'} label="Verified pharmacies" />
          <GlassStat value={meds.data?.total ?? '—'} label="Medicines listed" />
          <GlassStat value="Free" label="Delivery for now" />
        </div>
      </PageHero>

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        <PharmacyNav />
        {active.map((o) => (
          <Link key={o.id} href={`/pharmacy/delivery-tracking?order=${o.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-navy p-5 text-white shadow-card transition hover:bg-navy-600">
            <span className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange"><Package className="h-5 w-5" aria-hidden /></span>
              <span><span className="block font-semibold">{o.items.join(', ')}</span><span className="text-sm text-white/70">{o.code} · {PHARMACY_ORDER_STATUS_LABEL[o.status]} · {o.org.displayName}</span></span>
            </span>
            <span className="flex items-center gap-1 text-sm font-semibold">Track <ArrowRight className="h-4 w-4" /></span>
          </Link>
        ))}

        <nav aria-label="Pharmacy shortcuts" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { href: '/pharmacy/prescription-upload', label: 'Upload a prescription', hint: 'From any registered doctor', icon: FileUp, auth: true },
            { href: '/telemedicine', label: 'Need a prescription?', hint: 'Consult an HNW doctor online', icon: Pill },
            { href: '/pharmacy/nearby-pharmacies', label: 'Pharmacies near you', hint: 'Delivery or store pickup', icon: Store },
            { href: '/pharmacy/discount-eligibility', label: 'Offers', hint: 'Pharmacy discounts', icon: Percent },
            { href: '/pharmacy/order-history', label: 'My orders', hint: 'Track & reorder', icon: Truck, auth: true },
            { href: '/pharmacy/refill-reminder', label: 'Refill reminders', hint: 'Never run out', icon: BellRing, auth: true },
            { href: '/pharmacy/pharmacist-request', label: 'Ask a pharmacist', hint: 'Doses, timing, storage', icon: MessageCircleQuestion, auth: true },
            { href: '/pharmacy/returns', label: 'Returns', hint: 'Within 7 days', icon: Package, auth: true },
          ].map((a) => (
            <Link key={a.href} href={a.auth ? go(a.href) : a.href} className="group flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange-600 transition group-hover:bg-orange group-hover:text-white"><a.icon className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0"><span className="block font-semibold text-navy">{a.label}</span><span className="block truncate text-xs text-slate-500">{a.hint}</span></span>
            </Link>
          ))}
        </nav>

        <section className="grid items-center gap-6 overflow-hidden rounded-3xl bg-gradient-to-br from-navy to-navy-700 p-6 text-white shadow-card md:grid-cols-[1fr_auto] md:p-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gold">Two ways to order prescription medicines</p>
            <h2 className="mt-2 text-2xl font-semibold">Consult online, or upload a prescription you already have</h2>
            <p className="mt-2 max-w-2xl text-white/75">An HNW doctor’s e-prescription comes straight into the pharmacy. Or upload a clear photo or PDF of a prescription from any registered doctor. Either way, the pharmacist checks it before anything is sent.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/telemedicine" className={buttonClass({ variant: 'accent' })}>Consult a doctor</Link>
            <Link href={go('/pharmacy/prescription-upload')} className={buttonClass({ variant: 'secondary' })}>Upload prescription</Link>
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-xl font-semibold text-navy">Shop by category</h2>
          {cats.isLoading ? <LoadingBlock rows={2} /> : cats.error ? <ErrorState error={cats.error} onRetry={() => cats.refetch()} /> : (
            <div className="flex flex-wrap gap-2">{cats.data!.map((c) => <Link key={c.category} href={`/pharmacy/medicine-search?category=${encodeURIComponent(c.category)}`} className="rounded-full bg-white px-4 py-2 text-sm font-medium text-navy shadow-card ring-1 ring-navy-100/60 hover:bg-orange-50">{c.category} <span className="text-slate-400">· {c.count}</span></Link>)}</div>
          )}
        </section>

        {(offers.data?.length ?? 0) > 0 && (
          <section>
            <div className="mb-3 flex items-baseline justify-between"><h2 className="text-xl font-semibold text-navy">Pharmacy offers</h2><Link href="/pharmacy/discount-eligibility" className="text-sm font-medium text-orange-600 hover:underline">All offers</Link></div>
            <div className="grid gap-3 md:grid-cols-3 [&>*]:min-w-0">
              {offers.data!.slice(0, 3).map((d) => (
                <div key={d.id} className="flex items-center gap-4 rounded-3xl bg-gradient-to-r from-gold/20 via-amber-50 to-white p-5 ring-1 ring-gold/40">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold text-lg font-bold text-white">{pct(d.percentBps)}</span>
                  <div className="min-w-0"><p className="font-semibold text-navy">{d.name}</p><p className="truncate text-sm text-slate-600">{d.org.displayName}, {d.org.city}{d.minOrderPaise ? ` · on orders over ${formatINR(d.minOrderPaise)}` : ''}</p></div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <div className="mb-3 flex items-baseline justify-between"><h2 className="text-xl font-semibold text-navy">Medicines in stock</h2><Link href="/pharmacy/medicine-search" className="text-sm font-medium text-orange-600 hover:underline">Browse all</Link></div>
          {meds.isLoading ? <LoadingBlock rows={4} /> : meds.error ? <ErrorState error={meds.error} onRetry={() => meds.refetch()} /> : !featured.length ? <EmptyState icon={<Pill className="h-8 w-8" />} title="No medicines yet" description="Medicines appear once verified pharmacies list them." /> : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{featured.map((m) => <MedicineTile key={m.id} m={m} />)}</div>
          )}
        </section>
        <PharmacySafety />
        <p className="text-xs text-slate-500">All pharmacies, medicines, brands and prices in this demo are fictional sample data. Payments run in test mode.</p>
      </div>
    </>
  );
}

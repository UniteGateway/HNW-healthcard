'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BellRing, FileText, MapPin, Pill, Scale, Truck } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { DRUG_SCHEDULE_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import type { MedicineDetail } from '@/lib/pharmacy';
import { AddToCart, PharmacySafety, PharmacyShell, ScheduleBadge, formLabel } from '@/components/pharmacy-ui';

function Inner() {
  const sp = useSearchParams();
  const id = sp.get('id') ?? '';
  const city = sp.get('city') ?? '';
  const m = useQuery({ queryKey: ['pharmacy', 'medicine', id, city], queryFn: () => api<MedicineDetail>(`/pharmacy/medicines/${id}${city ? `?city=${encodeURIComponent(city)}` : ''}`), enabled: !!id });
  if (!id) return <PharmacyShell title="Medicine details"><EmptyState icon={<Pill className="h-8 w-8" />} title="Choose a medicine" description="Search for a medicine to see its details and prices." action={<Link href="/pharmacy/medicine-search" className={buttonClass({})}>Search medicines</Link>} /></PharmacyShell>;
  if (m.isLoading) return <div className="mx-auto max-w-7xl p-8"><LoadingBlock rows={6} /></div>;
  if (m.error) return <div className="mx-auto max-w-7xl p-8"><ErrorState error={m.error} onRetry={() => m.refetch()} /></div>;
  const d = m.data!;
  const inStock = d.offers.filter((o) => o.inStock);
  return (
    <PharmacyShell eyebrow={d.category} title={`${d.name} ${d.strength}`} description={`${d.genericName} · ${formLabel(d.form)} · ${d.packSize} · ${d.manufacturer}`}>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px] [&>*]:min-w-0">
        <div className="space-y-6">
          <Card>
            <CardBody className="flex flex-wrap items-center gap-6">
              <span className="grid h-24 w-24 place-items-center rounded-3xl bg-gradient-to-br from-orange-50 to-amber-50 text-orange-600 ring-1 ring-orange-100"><Pill className="h-10 w-10" aria-hidden /></span>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap gap-2"><ScheduleBadge schedule={d.schedule} /><Badge tone="neutral">{DRUG_SCHEDULE_LABEL[d.schedule]}</Badge>{d.isDemo && <Badge tone="neutral">Sample</Badge>}</div>
                <p className="text-sm text-slate-500">MRP {formatINR(d.mrpPaise)} {inStock.length > 0 && <>· from <span className="text-lg font-semibold text-navy">{formatINR(Math.min(...inStock.map((o) => o.pricePaise)))}</span></>}</p>
                {d.description && <p className="text-slate-700">{d.description}</p>}
              </div>
            </CardBody>
          </Card>
          {d.rxRequired && d.onlineSale && (
            <Notice tone="warning" title="Prescription needed">
              Add it to your cart, then attach a valid prescription at checkout — an HNW e-prescription or an upload from any registered doctor. The pharmacist checks it before your order is accepted. <Link href="/telemedicine" className="font-semibold underline">Consult an HNW doctor</Link>
            </Notice>
          )}
          {!d.onlineSale && <Notice tone="danger" title="Not sold online">This medicine is a Schedule X (narcotic or psychotropic) medicine. By law it can only be dispensed in person at a pharmacy against the original prescription.</Notice>}
          <Card>
            <CardHeader title="Prices at verified pharmacies" description={city ? `In ${city}. Delivery is free for now.` : 'Each pharmacy sets its own price, never above the MRP. Delivery is free for now.'} />
            <CardBody className="space-y-3">
              {!d.offers.length ? <EmptyState icon={<MapPin className="h-8 w-8" />} title="Not stocked yet" description="No verified pharmacy lists this medicine yet. Try a brand with the same salt." /> : d.offers.map((o) => (
                <div key={o.productId} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-soft p-4">
                  <div className="min-w-0">
                    <Link href={`/pharmacy/stores/${o.org.id}`} className="font-semibold text-navy hover:underline">{o.org.displayName}</Link>
                    <p className="text-sm text-slate-600">{o.org.city} · {[o.homeDelivery && 'Home delivery', o.storePickup && 'Store pickup'].filter(Boolean).join(' · ')}</p>
                    {o.lowStock && <p className="text-xs text-amber-700">Only a few left</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-right"><span className="block text-lg font-semibold text-navy">{formatINR(o.pricePaise)}</span>{o.pricePaise < o.mrpPaise && <span className="text-xs text-emerald-700">{Math.round((1 - o.pricePaise / o.mrpPaise) * 100)}% below MRP</span>}</span>
                    {o.inStock && d.onlineSale ? <AddToCart productId={o.productId} /> : <Badge tone="neutral">{d.onlineSale ? 'Out of stock' : 'In store only'}</Badge>}
                  </div>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
        <aside className="space-y-4">
          {d.alternatives > 0 && (
            <Link href={`/pharmacy/generic-comparison?id=${d.id}`} className="flex items-center gap-3 rounded-3xl bg-emerald-50 p-5 ring-1 ring-emerald-100 hover:bg-emerald-100">
              <Scale className="h-6 w-6 shrink-0 text-emerald-700" />
              <span className="min-w-0 flex-1"><span className="block font-semibold text-navy">Compare {d.alternatives} other brand{d.alternatives === 1 ? '' : 's'}</span><span className="text-sm text-slate-600">Same salt, strength and form</span></span>
              <ArrowRight className="h-4 w-4 text-emerald-700" />
            </Link>
          )}
          <Link href={`/pharmacy/refill-reminder?medicine=${d.id}`} className="flex items-center gap-3 rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 hover:bg-soft"><BellRing className="h-6 w-6 text-orange" /><span><span className="block font-semibold text-navy">Set a refill reminder</span><span className="text-sm text-slate-600">For medicines you take regularly</span></span></Link>
          <Link href="/pharmacy/prescription-upload" className="flex items-center gap-3 rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 hover:bg-soft"><FileText className="h-6 w-6 text-orange" /><span><span className="block font-semibold text-navy">Upload a prescription</span><span className="text-sm text-slate-600">PDF or photo, any registered doctor</span></span></Link>
          <div className="flex items-center gap-3 rounded-3xl bg-white p-5 text-sm text-slate-600 shadow-card ring-1 ring-navy-100/60"><Truck className="h-6 w-6 shrink-0 text-orange" /> Delivery times are each pharmacy’s estimate, not a guarantee.</div>
        </aside>
      </div>
      <Notice tone="info">This information is for reference only. Follow your doctor’s advice and the leaflet in the pack. HNW does not recommend medicines.</Notice>
      <PharmacySafety compact />
    </PharmacyShell>
  );
}
export default function ProductDetails() {
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><Inner /></Suspense>;
}

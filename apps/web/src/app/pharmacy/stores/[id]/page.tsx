'use client';
import Link from 'next/link';
import { use, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock, MapPin, MessageCircleQuestion, Phone, Search, Store, Truck } from 'lucide-react';
import { Badge, EmptyState, ErrorState, Input, LoadingBlock, Table, Td, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { pct, type Discount, type StoreLite } from '@/lib/pharmacy';
import type { DrugSchedule } from '@hnw/validation';
import { AddToCart, PharmacySafety, PharmacyShell, ScheduleBadge, formLabel } from '@/components/pharmacy-ui';

interface StoreDetail extends StoreLite {
  description: string | null;
  pharmacyProfile: { homeDelivery: boolean; storePickup: boolean; openingHours: string | null; deliveryEstimate: string | null; servicePincodes: string[] } | null;
  offers: Discount[];
  products: Array<{ productId: string; pricePaise: number; mrpPaise: number; inStock: boolean; medicine: { id: string; name: string; strength: string; form: string; packSize: string; genericName: string; schedule: DrugSchedule; category: string; rxRequired: boolean } }>;
}

export default function StorePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [q, setQ] = useState('');
  const s = useQuery({ queryKey: ['pharmacy', 'store', id], queryFn: () => api<StoreDetail>(`/pharmacy/stores/${id}`) });
  const list = useMemo(() => (s.data?.products ?? []).filter((p) => !q || `${p.medicine.name} ${p.medicine.genericName}`.toLowerCase().includes(q.toLowerCase())), [s.data, q]);
  if (s.isLoading) return <div className="mx-auto max-w-7xl p-8"><LoadingBlock rows={6} /></div>;
  if (s.error) return <div className="mx-auto max-w-7xl p-8"><ErrorState error={s.error} onRetry={() => s.refetch()} /></div>;
  const d = s.data!;
  const p = d.pharmacyProfile;
  return (
    <PharmacyShell eyebrow="Pharmacy" title={d.displayName} description={d.description ?? undefined} actions={<Link href={`/pharmacy/pharmacist-request?org=${d.id}`} className={buttonClass({ variant: 'secondary' })}><MessageCircleQuestion className="h-4 w-4" /> Ask the pharmacist</Link>}>
      <div className="grid gap-4 md:grid-cols-[1fr_320px] [&>*]:min-w-0">
        <div className="space-y-4">
          {d.offers.length > 0 && (
            <div className="flex flex-wrap gap-2">{d.offers.map((o) => <span key={o.id} className="rounded-full bg-gold/15 px-3 py-1.5 text-sm font-medium text-navy ring-1 ring-gold/40">{pct(o.percentBps)} off · {o.name}{o.minOrderPaise ? ` (over ${formatINR(o.minOrderPaise)})` : ''}</span>)}</div>
          )}
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" /><Input aria-label="Search this pharmacy" className="pl-9" placeholder={`Search ${d.products.length} medicines`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {!list.length ? <EmptyState icon={<Store className="h-8 w-8" />} title="Nothing matches" description="Try a different name." /> : (
            <Table head={['Medicine', 'Type', 'Price', '']}>
              {list.map((x) => (
                <tr key={x.productId}>
                  <Td><Link href={`/pharmacy/product-details?id=${x.medicine.id}`} className="font-medium text-navy hover:underline">{x.medicine.name} {x.medicine.strength}</Link><p className="text-xs text-slate-500">{x.medicine.genericName} · {formLabel(x.medicine.form)} · {x.medicine.packSize}</p></Td>
                  <Td><ScheduleBadge schedule={x.medicine.schedule} /></Td>
                  <Td className="whitespace-nowrap"><span className="font-semibold">{formatINR(x.pricePaise)}</span>{x.pricePaise < x.mrpPaise && <span className="ml-1 text-xs text-slate-400 line-through">{formatINR(x.mrpPaise)}</span>}</Td>
                  <Td className="text-right">{x.inStock ? <AddToCart productId={x.productId} size="sm" label="Add" /> : <Badge tone="neutral">Out of stock</Badge>}</Td>
                </tr>
              ))}
            </Table>
          )}
        </div>
        <aside className="space-y-3 rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 text-sm text-slate-700">
          <p className="flex gap-2"><MapPin className="h-4 w-4 shrink-0 text-orange" /> {d.addressLine}, {d.city} {d.pincode}</p>
          <p className="flex gap-2"><Phone className="h-4 w-4 shrink-0 text-orange" /> {d.contactPhone}</p>
          {p?.openingHours && <p className="flex gap-2"><Clock className="h-4 w-4 shrink-0 text-orange" /> {p.openingHours}</p>}
          {p?.homeDelivery && <p className="flex gap-2"><Truck className="h-4 w-4 shrink-0 text-orange" /> Home delivery{p.deliveryEstimate ? ` (estimate: ${p.deliveryEstimate.toLowerCase()})` : ''} to {p.servicePincodes.length ? `${p.servicePincodes.length} PIN codes` : 'its area'}</p>}
          {p?.storePickup && <p className="flex gap-2"><Store className="h-4 w-4 shrink-0 text-orange" /> Store pickup available</p>}
          <div className="flex flex-wrap gap-2 pt-1"><Badge tone="gold">Drug licence verified</Badge><Badge tone="gold">Registered pharmacist</Badge>{d.isDemo && <Badge tone="neutral">Sample</Badge>}</div>
        </aside>
      </div>
      <PharmacySafety compact />
    </PharmacyShell>
  );
}

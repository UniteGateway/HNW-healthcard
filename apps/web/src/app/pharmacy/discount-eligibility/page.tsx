'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BadgePercent, Info } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, Notice, Select } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { pct, type Discount } from '@/lib/pharmacy';
import { PharmacyShell } from '@/components/pharmacy-ui';

const SCOPE: Record<string, string> = { ALL: 'All medicines', OTC: 'Non-prescription items', CATEGORY: '' };

export default function DiscountEligibility() {
  const [city, setCity] = useState('');
  const q = useQuery({ queryKey: ['pharmacy', 'offers', city], queryFn: () => api<Discount[]>(`/pharmacy/offers${city ? `?city=${encodeURIComponent(city)}` : ''}`) });
  return (
    <PharmacyShell title="Offers and discounts" description="Discounts are set by each pharmacy and apply automatically in your cart. Only the single best offer applies to each medicine — offers don’t stack." actions={<Select aria-label="City" className="w-44" value={city} onChange={(e) => setCity(e.target.value)}><option value="">All cities</option>{['Pune', 'Mumbai', 'Hyderabad'].map((c) => <option key={c}>{c}</option>)}</Select>}>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<BadgePercent className="h-8 w-8" />} title="No offers right now" description="Pharmacies add offers from time to time. Prices are always at or below MRP." /> : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {q.data!.map((d) => (
            <Link key={d.id} href={`/pharmacy/stores/${d.org.id}`} className="flex flex-col rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 hover:shadow-lift">
              <div className="flex items-center gap-3"><span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-gold to-amber-500 text-lg font-bold text-white">{pct(d.percentBps)}</span><div><p className="font-semibold text-navy">{d.name}</p><p className="text-sm text-slate-600">{d.org.displayName}, {d.org.city}</p></div></div>
              <ul className="mt-4 space-y-1 text-sm text-slate-700">
                <li>Applies to: {d.appliesTo === 'CATEGORY' ? d.category : SCOPE[d.appliesTo]}</li>
                <li>{d.minOrderPaise ? `Orders over ${formatINR(d.minOrderPaise)}` : 'No minimum order'}</li>
                {d.endsAt && <li>Until {fmtDate(d.endsAt)}</li>}
              </ul>
            </Link>
          ))}
        </div>
      )}
      <Notice tone="info" title="About HNW membership pharmacy benefits"><span className="flex gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0" />Membership pharmacy savings are proposed and not live yet. They will only apply where HNW has a signed agreement with a pharmacy, and they’ll show here and in your cart when they do. Delivery is free for now.</span></Notice>
    </PharmacyShell>
  );
}

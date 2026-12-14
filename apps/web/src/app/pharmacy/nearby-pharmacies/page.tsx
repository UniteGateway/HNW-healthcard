'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Search, Store } from 'lucide-react';
import { Button, EmptyState, ErrorState, Input, LoadingBlock, Select } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import type { Store as StoreT } from '@/lib/pharmacy';
import { PharmacySafety, PharmacyShell, StoreCard } from '@/components/pharmacy-ui';

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const f = { city: sp.get('city') ?? '', pincode: sp.get('pincode') ?? '' };
  const [pin, setPin] = useState(f.pincode);
  const set = (p: Partial<typeof f>) => router.replace(`/pharmacy/nearby-pharmacies${qs({ ...f, ...p })}`, { scroll: false });
  const res = useQuery({ queryKey: ['pharmacy', 'stores', f], queryFn: () => api<StoreT[]>(`/pharmacy/stores${qs(f)}`) });
  return (
    <PharmacyShell title="Pharmacies near you" description="Every pharmacy here has a retail drug licence and a registered pharmacist that HNW has checked. Enter your PIN code to see who delivers to you.">
      <form onSubmit={(e) => { e.preventDefault(); set({ pincode: pin }); }} className="grid gap-2 rounded-3xl bg-white p-3 shadow-card ring-1 ring-navy-100/60 sm:grid-cols-[180px_1fr_auto]">
        <Select aria-label="City" value={f.city} onChange={(e) => set({ city: e.target.value })}><option value="">All cities</option>{['Pune', 'Mumbai', 'Hyderabad'].map((c) => <option key={c}>{c}</option>)}</Select>
        <Input aria-label="Your PIN code" inputMode="numeric" maxLength={6} placeholder="Your 6-digit PIN code" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        <Button type="submit" variant="accent"><Search className="h-4 w-4" /> Check delivery</Button>
      </form>
      {res.isLoading ? <LoadingBlock rows={6} /> : res.error ? <ErrorState error={res.error} onRetry={() => res.refetch()} /> : !res.data!.length ? (
        <EmptyState icon={<Store className="h-8 w-8" />} title="No pharmacies here yet" description="HNW is onboarding licensed pharmacies city by city. Try another city." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{res.data!.map((s) => <StoreCard key={s.id} s={s} />)}</div>
      )}
      <p className="text-sm text-slate-600">Own a pharmacy? <Link href="/partner/register?type=PHARMACY" className="font-semibold text-orange-600 hover:underline">Join HNW as a pharmacy partner</Link></p>
      <PharmacySafety compact />
    </PharmacyShell>
  );
}
export default function NearbyPharmacies() {
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><Inner /></Suspense>;
}

'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Pill, Search } from 'lucide-react';
import { Button, EmptyState, ErrorState, Input, LoadingBlock, Select } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import type { MedicineHit } from '@/lib/pharmacy';
import { MedicineTile, PharmacySafety, PharmacyShell } from '@/components/pharmacy-ui';

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const f = { q: sp.get('q') ?? '', category: sp.get('category') ?? '', city: sp.get('city') ?? '', page: sp.get('page') ?? '' };
  const [text, setText] = useState(f.q);
  const set = (p: Partial<typeof f>) => router.replace(`/pharmacy/medicine-search${qs({ ...f, page: '', ...p })}`, { scroll: false });
  const cats = useQuery({ queryKey: ['pharmacy', 'categories'], queryFn: () => api<Array<{ category: string; count: number }>>('/pharmacy/categories') });
  const res = useQuery({ queryKey: ['pharmacy', 'medicines', f], queryFn: () => api<{ total: number; page: number; pageSize: number; items: MedicineHit[] }>(`/pharmacy/medicines${qs(f)}`) });
  const pages = res.data ? Math.ceil(res.data.total / res.data.pageSize) : 1;
  return (
    <PharmacyShell title="Search medicines" description="Search by brand or salt name. Prices are each pharmacy’s own selling price, never above the printed MRP.">
      <form onSubmit={(e) => { e.preventDefault(); set({ q: text }); }} className="grid gap-2 rounded-3xl bg-white p-3 shadow-card ring-1 ring-navy-100/60 md:grid-cols-[1fr_220px_160px_auto]">
        <Input aria-label="Medicine or salt" placeholder="Medicine, salt or manufacturer" value={text} onChange={(e) => setText(e.target.value)} />
        <Select aria-label="Category" value={f.category} onChange={(e) => set({ category: e.target.value })}><option value="">All categories</option>{(cats.data ?? []).map((c) => <option key={c.category}>{c.category}</option>)}</Select>
        <Select aria-label="City" value={f.city} onChange={(e) => set({ city: e.target.value })}><option value="">All cities</option>{['Pune', 'Mumbai', 'Hyderabad'].map((c) => <option key={c}>{c}</option>)}</Select>
        <Button type="submit" variant="accent"><Search className="h-4 w-4" /> Search</Button>
      </form>
      {res.isLoading ? <LoadingBlock rows={6} /> : res.error ? <ErrorState error={res.error} onRetry={() => res.refetch()} /> : !res.data!.items.length ? (
        <EmptyState icon={<Pill className="h-8 w-8" />} title="No medicines match" description="Check the spelling, or search by the salt (generic) name." />
      ) : (
        <>
          <p className="text-sm text-slate-600">{res.data!.total} medicine{res.data!.total === 1 ? '' : 's'}{f.city && ` · prices in ${f.city}`}</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{res.data!.items.map((m) => <MedicineTile key={m.id} m={m} href={`/pharmacy/product-details?id=${m.id}${f.city ? `&city=${encodeURIComponent(f.city)}` : ''}`} />)}</div>
          {pages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button variant="secondary" size="sm" disabled={res.data!.page <= 1} onClick={() => set({ ...f, page: String(res.data!.page - 1) })}>Previous</Button>
              <span className="text-sm text-slate-600">Page {res.data!.page} of {pages}</span>
              <Button variant="secondary" size="sm" disabled={res.data!.page >= pages} onClick={() => set({ ...f, page: String(res.data!.page + 1) })}>Next</Button>
            </div>
          )}
        </>
      )}
      <PharmacySafety compact />
    </PharmacyShell>
  );
}
export default function MedicineSearch() {
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><Inner /></Suspense>;
}

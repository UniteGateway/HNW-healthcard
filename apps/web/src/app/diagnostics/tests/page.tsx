'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Search } from 'lucide-react';
import { Button, EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Select } from '@hnw/ui';
import { LAB_CATEGORIES, LAB_CATEGORY_LABEL } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { useMe } from '@/lib/session';
import type { LabTest } from '@/lib/labs';
import { ClinicalNotice, TestRow } from '@/components/lab-ui';

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const me = useMe().data;
  const f = { q: sp.get('q') ?? '', city: sp.get('city') ?? '', category: sp.get('category') ?? '', home: sp.get('home') ?? '' };
  const [text, setText] = useState(f.q);
  const set = (p: Partial<typeof f>) => router.replace(`/diagnostics/tests${qs({ ...f, ...p })}`, { scroll: false });
  const cities = useQuery({ queryKey: ['labs', 'cities'], queryFn: () => api<string[]>('/labs/cities') });
  const res = useQuery({ queryKey: ['labs', 'tests', f], queryFn: () => api<LabTest[]>(`/labs/tests${qs(f)}`) });
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Labs & diagnostics" title="Test catalogue" description="Compare the same test across verified labs. Prices are set by each lab." />
      <form onSubmit={(e) => { e.preventDefault(); set({ q: text }); }} className="grid gap-2 rounded-3xl bg-white p-3 shadow-card ring-1 ring-navy-100/60 md:grid-cols-[1fr_150px_190px_auto_auto]">
        <Input aria-label="Test name" placeholder="Test name" value={text} onChange={(e) => setText(e.target.value)} />
        <Select aria-label="City" value={f.city} onChange={(e) => set({ city: e.target.value })}><option value="">All cities</option>{(cities.data ?? []).map((c) => <option key={c}>{c}</option>)}</Select>
        <Select aria-label="Type" value={f.category} onChange={(e) => set({ category: e.target.value })}><option value="">All types</option>{LAB_CATEGORIES.map((c) => <option key={c} value={c}>{LAB_CATEGORY_LABEL[c]}</option>)}</Select>
        <label className="flex items-center gap-2 px-2 text-sm text-navy"><input type="checkbox" className="h-4 w-4 accent-orange" checked={f.home === 'true'} onChange={(e) => set({ home: e.target.checked ? 'true' : '' })} /> Home collection</label>
        <Button type="submit" variant="accent"><Search className="h-4 w-4" /> Search</Button>
      </form>
      {res.isLoading ? <LoadingBlock rows={6} /> : res.error ? <ErrorState error={res.error} onRetry={() => res.refetch()} /> : res.data!.length === 0 ? (
        <EmptyState icon={<ClipboardList className="h-8 w-8" />} title="No tests match" description="Try a shorter name, e.g. “sugar” or “thyroid”." />
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">{res.data!.length} result{res.data!.length === 1 ? '' : 's'}</p>
          {res.data!.map((t) => (
            <div key={t.id} className="relative">
              <TestRow t={t} showLab />
              <Link href={me ? `/diagnostics/book?lab=${t.org!.id}&tests=${t.id}` : `/login?next=${encodeURIComponent(`/diagnostics/book?lab=${t.org!.id}&tests=${t.id}`)}`} className="absolute right-4 top-4 hidden rounded-full bg-orange px-3 py-1 text-xs font-semibold text-white hover:bg-orange-600 sm:block" aria-label={`Book ${t.name} at ${t.org!.displayName}`}>Book</Link>
            </div>
          ))}
        </div>
      )}
      <ClinicalNotice />
    </div>
  );
}
export default function TestCatalogue() {
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><Inner /></Suspense>;
}

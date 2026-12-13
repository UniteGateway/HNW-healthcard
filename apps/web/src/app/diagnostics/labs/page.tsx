'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical, Search } from 'lucide-react';
import { Button, EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Select } from '@hnw/ui';
import { IMAGING_MODALITIES, LAB_CATEGORIES, LAB_CATEGORY_LABEL, MODALITY_LABEL } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import type { LabHit } from '@/lib/labs';
import { ClinicalNotice, LabCard } from '@/components/lab-ui';

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const f = { city: sp.get('city') ?? '', category: sp.get('category') ?? '', modality: sp.get('modality') ?? '', home: sp.get('home') ?? '', q: sp.get('q') ?? '' };
  const [text, setText] = useState(f.q);
  const set = (patch: Partial<typeof f>) => router.replace(`/diagnostics/labs${qs({ ...f, ...patch })}`, { scroll: false });
  const cities = useQuery({ queryKey: ['labs', 'cities'], queryFn: () => api<string[]>('/labs/cities') });
  const res = useQuery({ queryKey: ['labs', 'search', f], queryFn: () => api<LabHit[]>(`/labs${qs(f)}`) });
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Labs & diagnostics" title="Find a lab" description="HNW lists only labs whose licences and accreditation it has verified." />
      <form onSubmit={(e) => { e.preventDefault(); set({ q: text }); }} className="grid gap-2 rounded-3xl bg-white p-3 shadow-card ring-1 ring-navy-100/60 md:grid-cols-[1fr_150px_190px_150px_auto_auto]">
        <Input aria-label="Lab or test" placeholder="Lab name or test" value={text} onChange={(e) => setText(e.target.value)} />
        <Select aria-label="City" value={f.city} onChange={(e) => set({ city: e.target.value })}><option value="">All cities</option>{(cities.data ?? []).map((c) => <option key={c}>{c}</option>)}</Select>
        <Select aria-label="Type of test" value={f.category} onChange={(e) => set({ category: e.target.value })}><option value="">All test types</option>{LAB_CATEGORIES.map((c) => <option key={c} value={c}>{LAB_CATEGORY_LABEL[c]}</option>)}</Select>
        <Select aria-label="Scan" value={f.modality} onChange={(e) => set({ modality: e.target.value })}><option value="">Any scan</option>{IMAGING_MODALITIES.map((m) => <option key={m} value={m}>{MODALITY_LABEL[m]}</option>)}</Select>
        <label className="flex items-center gap-2 px-2 text-sm text-navy"><input type="checkbox" checked={f.home === 'true'} onChange={(e) => set({ home: e.target.checked ? 'true' : '' })} className="h-4 w-4 accent-orange" /> Home collection</label>
        <Button type="submit" variant="accent"><Search className="h-4 w-4" /> Search</Button>
      </form>
      {res.isLoading ? <LoadingBlock rows={6} /> : res.error ? <ErrorState error={res.error} onRetry={() => res.refetch()} /> : res.data!.length === 0 ? (
        <EmptyState icon={<FlaskConical className="h-8 w-8" />} title="No labs match" description="Try another city or remove a filter." />
      ) : (
        <>
          <p className="text-sm text-slate-600">{res.data!.length} lab{res.data!.length === 1 ? '' : 's'}{f.city && ` in ${f.city}`}</p>
          <div className="grid gap-4 lg:grid-cols-2">{res.data!.map((l) => <LabCard key={l.id} l={l} />)}</div>
        </>
      )}
      <ClinicalNotice />
      <p className="text-xs text-slate-500">All labs shown in this demo are fictional sample data.</p>
    </div>
  );
}
export default function LabSearch() {
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><Inner /></Suspense>;
}

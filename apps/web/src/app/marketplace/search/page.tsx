'use client';
import { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { SearchX, LocateFixed } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Select } from '@hnw/ui';
import { IMG, PageHero, VERTICAL_IMAGE } from '@/components/visuals';
import { BedType, EquipmentClass, StaffRole, VERTICAL_LABELS } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { humanize, fromLocalInput } from '@/lib/format';
import { ResourceCard, type PublicResource } from '@/components/resource-card';

const FIELDS = ['vertical', 'q', 'city', 'specialty', 'bedType', 'staffRole', 'equipmentClass', 'from', 'to', 'b2cOnly', 'sort', 'lat', 'lng', 'radiusKm', 'page'] as const;

function SearchInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const params = useMemo(() => Object.fromEntries(FIELDS.map((f) => [f, sp.get(f) ?? ''])) as Record<(typeof FIELDS)[number], string>, [sp]);
  const set = (patch: Partial<typeof params>) => router.replace(`/marketplace/search${qs({ ...params, ...patch, page: patch.page ?? '' })}`);
  const apiParams = {
    ...params,
    from: params.from ? fromLocalInput(params.from).toISOString() : '',
    to: params.to ? fromLocalInput(params.to).toISOString() : '',
  };
  const stats = useQuery({ queryKey: ['stats'], queryFn: () => api<{ cities: string[] }>('/marketplace/stats') });
  const q = useQuery({
    queryKey: ['search', apiParams],
    queryFn: () => api<{ total: number; page: number; pageSize: number; results: PublicResource[] }>(`/marketplace/search${qs(apiParams)}`),
    placeholderData: (p) => p,
  });
  const v = params.vertical;
  const page = Number(params.page || 1);
  return (
    <div>
      <PageHero size="sm" image={VERTICAL_IMAGE[v] ?? IMG.hospital} eyebrow="Search the marketplace" title={v ? VERTICAL_LABELS[v as keyof typeof VERTICAL_LABELS] : 'All healthcare infrastructure'} description="Only HNW-verified providers with current licences appear in results." />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <Card className="h-fit space-y-4 p-5 lg:sticky lg:top-24" aria-label="Filters">
          <Field label="Vertical" htmlFor="f-v">
            <Select id="f-v" value={v} onChange={(e) => set({ vertical: e.target.value, bedType: '', staffRole: '', equipmentClass: '' })}>
              <option value="">All verticals</option>
              {Object.entries(VERTICAL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Keyword" htmlFor="f-q"><Input id="f-q" defaultValue={params.q} onBlur={(e) => set({ q: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && set({ q: (e.target as HTMLInputElement).value })} placeholder="e.g. Cardiology" /></Field>
          <Field label="City" htmlFor="f-city">
            <Select id="f-city" value={params.city} onChange={(e) => set({ city: e.target.value })}>
              <option value="">Any city</option>
              {stats.data?.cities.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Field>
          <Button type="button" variant="secondary" size="sm" className="w-full" onClick={() => navigator.geolocation?.getCurrentPosition((p) => set({ lat: String(p.coords.latitude), lng: String(p.coords.longitude), radiusKm: '50', sort: 'distance' }))}>
            <LocateFixed className="h-4 w-4" /> Near me (50 km)
          </Button>
          {params.lat && <button className="text-xs underline" onClick={() => set({ lat: '', lng: '', radiusKm: '', sort: '' })}>Clear location</button>}
          <Field label="Specialty" htmlFor="f-sp"><Input id="f-sp" defaultValue={params.specialty} onBlur={(e) => set({ specialty: e.target.value })} placeholder="Exact specialty" /></Field>
          {v === 'HOSPITAL_BED' && (
            <Field label="Bed category" htmlFor="f-bed">
              <Select id="f-bed" value={params.bedType} onChange={(e) => set({ bedType: e.target.value })}>
                <option value="">Any</option>{Object.keys(BedType).map((b) => <option key={b} value={b}>{humanize(b)}</option>)}
              </Select>
            </Field>
          )}
          {v === 'MEDICAL_STAFFING' && (
            <Field label="Role" htmlFor="f-role">
              <Select id="f-role" value={params.staffRole} onChange={(e) => set({ staffRole: e.target.value })}>
                <option value="">Any</option>{Object.keys(StaffRole).map((b) => <option key={b} value={b}>{humanize(b)}</option>)}
              </Select>
            </Field>
          )}
          {v === 'DIAGNOSTIC_CAPACITY' && (
            <Field label="Equipment class" htmlFor="f-eq">
              <Select id="f-eq" value={params.equipmentClass} onChange={(e) => set({ equipmentClass: e.target.value })}>
                <option value="">Any</option>{Object.keys(EquipmentClass).map((b) => <option key={b} value={b}>{humanize(b)}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Available from" htmlFor="f-from"><Input id="f-from" type="datetime-local" value={params.from} onChange={(e) => set({ from: e.target.value })} /></Field>
          <Field label="Available until" htmlFor="f-to"><Input id="f-to" type="datetime-local" value={params.to} onChange={(e) => set({ to: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm text-navy"><input type="checkbox" checked={params.b2cOnly === 'true'} onChange={(e) => set({ b2cOnly: e.target.checked ? 'true' : '' })} /> Open to member requests</label>
          <Field label="Sort" htmlFor="f-sort">
            <Select id="f-sort" value={params.sort || 'relevance'} onChange={(e) => set({ sort: e.target.value })}>
              <option value="relevance">Relevance</option><option value="rating">Rating</option><option value="price">Price</option><option value="distance">Distance</option>
            </Select>
          </Field>
        </Card>
        <div>
          {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.results.length ? (
            <EmptyState icon={<SearchX className="h-8 w-8" />} title="No matching listings" description="Try another city, widen your dates or remove filters." action={<Button variant="secondary" onClick={() => router.replace('/marketplace/search')}>Clear filters</Button>} />
          ) : (
            <>
              <p className="mb-3 text-sm text-slate-600" aria-live="polite">{q.data.total} result{q.data.total === 1 ? '' : 's'}</p>
              <div className="grid gap-5 md:grid-cols-2">{q.data.results.map((r) => <ResourceCard key={r.id} r={r} />)}</div>
              {q.data.total > q.data.pageSize && (
                <div className="mt-6 flex justify-center gap-2">
                  <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}>Previous</Button>
                  <span className="self-center text-sm text-slate-500">Page {page} of {Math.ceil(q.data.total / q.data.pageSize)}</span>
                  <Button variant="secondary" size="sm" disabled={page * q.data.pageSize >= q.data.total} onClick={() => set({ page: String(page + 1) })}>Next</Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}

export default function SearchPage() {
  return <Suspense fallback={<div className="p-10"><LoadingBlock /></div>}><SearchInner /></Suspense>;
}

'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck2, Gift, Hospital, ListChecks, Search, Send } from 'lucide-react';
import { Button, ErrorState, EmptyState, Input, LoadingBlock, Select } from '@hnw/ui';
import { SPECIALTIES } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { useMe } from '@/lib/session';
import type { HospitalHit } from '@/lib/opd';
import { HospitalCard, OpdUrgentNotice } from '@/components/opd-ui';
import { IMG, PageHero } from '@/components/visuals';

const CITIES = ['Pune', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'New Delhi', 'Ahmedabad', 'Kolkata', 'Jaipur', 'Kochi'];

function SearchInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const me = useMe().data;
  const city = sp.get('city') ?? '';
  const specialty = sp.get('specialty') ?? '';
  const q = sp.get('q') ?? '';
  const [text, setText] = useState(q);
  const set = (patch: Record<string, string>) => router.replace(`/hospitals${qs({ city, specialty, q, ...patch })}`, { scroll: false });
  const res = useQuery({ queryKey: ['hospitals', city, specialty, q], queryFn: () => api<HospitalHit[]>(`/hospitals${qs({ city, specialty, q })}`) });
  return (
    <>
      <PageHero image={IMG.hospital} eyebrow="Hospitals & OPD" title="Book an OPD visit at a verified hospital" description="Search HNW-verified hospitals by city and specialty, see live OPD slots and book in under a minute. Members can use free OPD visits where their card includes them." priority>
        <form onSubmit={(e) => { e.preventDefault(); set({ q: text }); }} className="grid gap-2 rounded-3xl bg-white/95 p-2 shadow-lift sm:grid-cols-[1fr_170px_220px_auto]">
          <Input aria-label="Hospital or area" placeholder="Hospital name or area" value={text} onChange={(e) => setText(e.target.value)} className="border-0 bg-transparent text-navy" />
          <Select aria-label="City" value={city} onChange={(e) => set({ city: e.target.value })} className="text-navy"><option value="">All cities</option>{CITIES.map((c) => <option key={c}>{c}</option>)}</Select>
          <Select aria-label="Specialty" value={specialty} onChange={(e) => set({ specialty: e.target.value })} className="text-navy"><option value="">All specialties</option>{SPECIALTIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          <Button type="submit" variant="accent"><Search className="h-4 w-4" /> Search</Button>
        </form>
      </PageHero>
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <nav aria-label="OPD shortcuts" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { href: '/hospitals/free-opd-slots', label: 'Free OPD slots', hint: 'With your membership', icon: Gift },
            { href: '/hospitals/upcoming-appointments', label: 'My appointments', hint: 'Check-in, reschedule, cancel', icon: CalendarCheck2 },
            { href: '/hospitals/specialties', label: 'Browse specialties', hint: '18 OPD specialties', icon: ListChecks },
            { href: '/hospitals/specialist-referral', label: 'Referrals', hint: 'From your doctors', icon: Send },
          ].map((a) => (
            <Link key={a.href} href={me || a.href === '/hospitals/specialties' ? a.href : `/login?next=${a.href}`} className="group flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange-600 transition group-hover:bg-orange group-hover:text-white"><a.icon className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0"><span className="block font-semibold text-navy">{a.label}</span><span className="block truncate text-xs text-slate-500">{a.hint}</span></span>
            </Link>
          ))}
        </nav>
        <OpdUrgentNotice />
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-semibold text-navy">{res.data ? `${res.data.length} hospital${res.data.length === 1 ? '' : 's'}` : 'Hospitals'}{city && ` in ${city}`}</h2>
          <Link href="/hospitals/map" className="text-sm font-medium text-orange-600 hover:underline">Map view</Link>
          {(city || specialty || q) && <button className="text-sm font-medium text-orange-600 hover:underline" onClick={() => { setText(''); router.replace('/hospitals'); }}>Clear filters</button>}
        </div>
        {res.isLoading ? <LoadingBlock rows={6} /> : res.error ? <ErrorState error={res.error} onRetry={() => res.refetch()} /> : res.data!.length === 0 ? (
          <EmptyState icon={<Hospital className="h-8 w-8" />} title="No hospitals match" description="Try another city or specialty. HNW lists only hospitals whose licences we have verified." />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">{res.data!.map((h) => <HospitalCard key={h.id} h={h} specialty={specialty || undefined} />)}</div>
        )}
        <p className="text-xs text-slate-500">All hospitals, doctors and slots shown in this demo are fictional sample data. Slot availability changes in real time and is confirmed only when you book.</p>
      </div>
    </>
  );
}

export default function HospitalSearch() {
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><SearchInner /></Suspense>;
}

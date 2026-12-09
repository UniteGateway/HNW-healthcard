'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, Microscope, Search, Stethoscope, Syringe } from 'lucide-react';
import { Button, Card, Input, PageHeader, Select } from '@hnw/ui';
import { VERTICAL_LABELS } from '@hnw/validation';
import { api } from '@/lib/api';
import { DemoNotice, EmergencyNotice } from '@/components/notices';

const V = [
  { key: 'OPERATION_THEATRE', icon: Syringe, who: 'B2B · hospitals & surgical teams' },
  { key: 'MEDICAL_STAFFING', icon: Stethoscope, who: 'B2B · home-care staff for members' },
  { key: 'HOSPITAL_BED', icon: BedDouble, who: 'B2B transfers · member admission requests' },
  { key: 'DIAGNOSTIC_CAPACITY', icon: Microscope, who: 'B2B capacity · member tests & home equipment' },
] as const;

export default function MarketplaceHome() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const { data } = useQuery({ queryKey: ['stats'], queryFn: () => api<{ listingsByVertical: Record<string, number>; cities: string[] }>('/marketplace/stats') });
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Module 29" title="Healthcare Infrastructure Marketplace" description="Rent operation theatres, engage verified clinicians, request hospital beds and book diagnostic capacity — with compliance checks at every step." />
      <Card className="p-4">
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); router.push(`/marketplace/search?q=${encodeURIComponent(q)}&city=${encodeURIComponent(city)}`); }}>
          <label className="sr-only" htmlFor="q">Search</label>
          <Input id="q" placeholder="Specialty, facility, test or equipment (e.g. Orthopaedics, ICU, MRI)" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="sr-only" htmlFor="city">City</label>
          <Select id="city" value={city} onChange={(e) => setCity(e.target.value)} className="sm:max-w-[200px]">
            <option value="">All cities</option>
            {data?.cities.map((c) => <option key={c}>{c}</option>)}
          </Select>
          <Button type="submit"><Search className="h-4 w-4" /> Search</Button>
        </form>
      </Card>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {V.map(({ key, icon: Icon, who }) => (
          <Link key={key} href={`/marketplace/search?vertical=${key}`} className="group">
            <Card className="h-full p-6 transition group-hover:shadow-lift">
              <Icon className="h-6 w-6 text-orange" aria-hidden />
              <h2 className="mt-3 font-semibold text-navy">{VERTICAL_LABELS[key]}</h2>
              <p className="mt-1 text-xs text-slate-500">{who}</p>
              <p className="mt-4 text-sm font-medium text-navy">{data?.listingsByVertical[key] ?? '—'} live listings →</p>
            </Card>
          </Link>
        ))}
      </div>
      <div className="mt-6 space-y-3">
        <EmergencyNotice />
        <DemoNotice />
      </div>
    </div>
  );
}

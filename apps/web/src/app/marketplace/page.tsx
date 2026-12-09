'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BedDouble, CalendarCheck2, FileSignature, MapPin, Microscope, Search, ShieldCheck, Stethoscope, Syringe, Wallet } from 'lucide-react';
import { Button, Card, Input, Select } from '@hnw/ui';
import { VERTICAL_LABELS } from '@hnw/validation';
import { api } from '@/lib/api';
import { DemoNotice, EmergencyNotice } from '@/components/notices';
import { IMG, PageHero, VERTICAL_IMAGE } from '@/components/visuals';

const V = [
  { key: 'OPERATION_THEATRE', icon: Syringe, who: 'B2B · hospitals & surgical teams', blurb: 'Modular and day-care theatres by the hour, day or procedure.' },
  { key: 'MEDICAL_STAFFING', icon: Stethoscope, who: 'B2B · home-care staff for members', blurb: 'Credential-verified surgeons, intensivists, nurses and caregivers.' },
  { key: 'HOSPITAL_BED', icon: BedDouble, who: 'B2B transfers · member admission requests', blurb: 'Ward, ICU and HDU capacity — always verified by the hospital.' },
  { key: 'DIAGNOSTIC_CAPACITY', icon: Microscope, who: 'B2B capacity · member tests & home equipment', blurb: 'Lab capacity, MRI/CT scanner time and equipment rental.' },
] as const;

const STEPS = [
  { icon: Search, title: 'Search', text: 'Filter by city, specialty, dates and price unit.' },
  { icon: CalendarCheck2, title: 'Request', text: 'Pick a slot on the live calendar and send a request.' },
  { icon: ShieldCheck, title: 'Compliance check', text: 'Licences, staffing and readiness confirmed before approval.' },
  { icon: FileSignature, title: 'Agreement', text: 'Both parties accept a dated service agreement.' },
  { icon: Wallet, title: 'Pay & settle', text: 'Advance, GST invoice, refunds and provider settlement.' },
];

const QUICK = ['Orthopaedics', 'ICU', 'MRI', 'Cardiac', 'Home nurse', 'Dialysis'];

export default function MarketplaceHome() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const { data } = useQuery({ queryKey: ['stats'], queryFn: () => api<{ listingsByVertical: Record<string, number>; cities: string[] }>('/marketplace/stats') });
  const total = data ? Object.values(data.listingsByVertical).reduce((a, b) => a + b, 0) : null;
  const go = (term: string, c = city) => router.push(`/marketplace/search?q=${encodeURIComponent(term)}&city=${encodeURIComponent(c)}`);
  return (
    <div>
      <PageHero
        priority
        size="lg"
        image={IMG.ot}
        eyebrow="Module 29 · Healthcare Infrastructure Marketplace"
        title={<>Rent healthcare capacity <span className="text-orange">with confidence</span></>}
        description="Operation theatres, verified clinicians, hospital beds and diagnostic capacity — with licence checks, agreements, payments and settlements built in."
      >
        <Card className="max-w-3xl p-2 shadow-lift">
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); go(q); }}>
            <label className="sr-only" htmlFor="q">Search</label>
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <Input id="q" className="border-0 pl-9 shadow-none ring-0 focus:ring-0" placeholder="Specialty, facility, test or equipment" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <label className="sr-only" htmlFor="city">City</label>
            <div className="relative sm:w-48">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <Select id="city" value={city} onChange={(e) => setCity(e.target.value)} className="pl-9">
                <option value="">All cities</option>
                {data?.cities.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </div>
            <Button type="submit" variant="accent" className="sm:px-6"><Search className="h-4 w-4" /> Search</Button>
          </form>
        </Card>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-white/60">Popular:</span>
          {QUICK.map((t) => <button key={t} type="button" onClick={() => go(t)} className="rounded-full bg-white/10 px-3 py-1 font-medium text-white ring-1 ring-white/20 transition hover:bg-white/20">{t}</button>)}
        </div>
        <dl className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-sm">
          <div><dt className="text-white/60">Live listings</dt><dd className="text-2xl font-bold">{total ?? '—'}</dd></div>
          <div><dt className="text-white/60">Cities</dt><dd className="text-2xl font-bold">{data?.cities.length ?? '—'}</dd></div>
          <div><dt className="text-white/60">Verticals</dt><dd className="text-2xl font-bold">4</dd></div>
        </dl>
      </PageHero>

      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Four verticals</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-navy sm:text-3xl">What do you need today?</h2>
          </div>
          <Link href="/marketplace/search" className="inline-flex items-center gap-1 text-sm font-semibold text-navy hover:text-orange-600">Browse everything <ArrowRight className="h-4 w-4" /></Link>
        </div>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {V.map(({ key, icon: Icon, who, blurb }) => (
            <Link key={key} href={`/marketplace/search?vertical=${key}`} className="group block rounded-3xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange">
              <Card className="h-full overflow-hidden rounded-3xl transition duration-300 group-hover:-translate-y-1 group-hover:shadow-lift">
                <div className="relative h-44">
                  <Image src={VERTICAL_IMAGE[key]} alt="" fill sizes="(min-width: 1024px) 300px, 50vw" className="object-cover transition duration-500 group-hover:scale-105" />
                  <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy-900/85 to-transparent" />
                  <span className="absolute left-4 top-4 grid h-10 w-10 place-items-center rounded-xl bg-white/95 text-orange shadow"><Icon className="h-5 w-5" aria-hidden /></span>
                  <span className="absolute bottom-3 right-4 rounded-full bg-orange px-2.5 py-1 text-xs font-bold text-white">{data?.listingsByVertical[key] ?? '—'} live</span>
                </div>
                <div className="p-5">
                  <h3 className="font-semibold leading-snug text-navy">{VERTICAL_LABELS[key]}</h3>
                  <p className="mt-1 text-sm text-slate-600">{blurb}</p>
                  <p className="mt-3 text-xs font-medium text-slate-500">{who}</p>
                  <p className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-orange-600">{data?.listingsByVertical[key] ?? '—'} live listings <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" /></p>
                </div>
              </Card>
            </Link>
          ))}
        </div>

        <section className="mt-14 rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/60 sm:p-8" aria-labelledby="how">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">How it works</p>
          <h2 id="how" className="mt-1 text-2xl font-bold tracking-tight text-navy">From request to settlement, in one place</h2>
          <ol className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-navy to-navy-500 text-white shadow"><s.icon className="h-5 w-5" aria-hidden /></span>
                  <span className="text-xs font-bold text-orange">0{i + 1}</span>
                </div>
                <h3 className="mt-3 font-semibold text-navy">{s.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-8 grid gap-5 lg:grid-cols-2">
          <div className="relative isolate overflow-hidden rounded-3xl bg-navy-900 p-7 text-white">
            <Image src={IMG.hospital} alt="" fill sizes="600px" className="-z-20 object-cover opacity-40" />
            <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-br from-navy-900 to-navy-900/60" />
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-300">For hospitals & providers</p>
            <h3 className="mt-2 text-xl font-bold">List idle theatres, beds and scanner time</h3>
            <p className="mt-2 max-w-md text-sm text-white/75">Verification, real-time calendars, approvals and settlements — in a dedicated workspace.</p>
            <Link href="/partner" className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-orange px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600">Provider portal <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="relative isolate overflow-hidden rounded-3xl bg-orange-50 p-7 ring-1 ring-orange-100">
            <Image src={IMG.nursing} alt="" fill sizes="600px" className="-z-20 object-cover object-right opacity-30" />
            <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-orange-50 via-orange-50/90 to-orange-50/30" />
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-600">For HNW members</p>
            <h3 className="mt-2 text-xl font-bold text-navy">Request a bed, a test or home-care staff</h3>
            <p className="mt-2 max-w-md text-sm text-slate-700">Eligible requests only. Providers confirm every booking, and bed admissions are verified by the hospital.</p>
            <Link href="/marketplace/bookings" className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy-600">My bookings <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </section>

        <div className="mt-8 space-y-3">
          <EmergencyNotice />
          <DemoNotice />
        </div>
      </div>
    </div>
  );
}

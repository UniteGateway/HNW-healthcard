'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BedDouble, Microscope, ShieldCheck, Stethoscope, Syringe, Building2, BadgeCheck, FileSignature } from 'lucide-react';
import { Button, Card } from '@hnw/ui';
import { VERTICAL_LABELS } from '@hnw/validation';
import { api } from '@/lib/api';
import { LinkButton } from '@/components/link-button';
import { EmergencyNotice } from '@/components/notices';

const VERTICALS = [
  { key: 'OPERATION_THEATRE', icon: Syringe, text: 'Credentialed surgical teams book modular and day-care theatres by the hour or procedure.' },
  { key: 'MEDICAL_STAFFING', icon: Stethoscope, text: 'Verified surgeons, anaesthesiologists, intensivists, nurses and allied staff for locum and visiting cover.' },
  { key: 'HOSPITAL_BED', icon: BedDouble, text: 'Hospital-to-hospital transfers and member admission requests — always verified by the hospital.' },
  { key: 'DIAGNOSTIC_CAPACITY', icon: Microscope, text: 'Outsourced lab testing, scanner time and medical equipment rental with licences on file.' },
] as const;

export default function Home() {
  const { data } = useQuery({ queryKey: ['stats'], queryFn: () => api<{ listingsByVertical: Record<string, number>; verifiedProviders: number; cities: string[] }>('/marketplace/stats') });
  return (
    <div>
      <section className="relative overflow-hidden bg-gradient-to-b from-white to-soft">
        <div className="mx-auto max-w-7xl px-4 pb-16 pt-16 sm:px-6 sm:pt-24">
          <p className="text-sm font-semibold uppercase tracking-widest text-orange">HNW — Health &amp; Wealth</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-navy sm:text-6xl">One Card for Health &amp; Wealth Solutions.</h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-600">
            The HNW Healthcare Infrastructure Marketplace connects hospitals, doctors, labs, equipment owners and staffing agencies — with verification, agreements, payments and settlements built in.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <LinkButton href="/marketplace" size="lg">Explore the marketplace <ArrowRight className="h-4 w-4" /></LinkButton>
            <LinkButton href="/partner/register" size="lg" variant="secondary">List your facility</LinkButton>
          </div>
          {data && (
            <dl className="mt-12 grid max-w-2xl grid-cols-3 gap-6">
              <div><dt className="text-xs uppercase tracking-wide text-slate-500">Verified providers</dt><dd className="text-3xl font-semibold text-navy">{data.verifiedProviders}</dd></div>
              <div><dt className="text-xs uppercase tracking-wide text-slate-500">Live listings</dt><dd className="text-3xl font-semibold text-navy">{Object.values(data.listingsByVertical).reduce((a, b) => a + b, 0)}</dd></div>
              <div><dt className="text-xs uppercase tracking-wide text-slate-500">Cities</dt><dd className="text-3xl font-semibold text-navy">{data.cities.length}</dd></div>
            </dl>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <h2 className="text-2xl font-semibold text-navy">Four independent verticals</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {VERTICALS.map(({ key, icon: Icon, text }) => (
            <Link key={key} href={`/marketplace/search?vertical=${key}`} className="group">
              <Card className="h-full p-6 transition group-hover:shadow-lift">
                <Icon className="h-6 w-6 text-orange" aria-hidden />
                <h3 className="mt-4 font-semibold text-navy">{VERTICAL_LABELS[key]}</h3>
                <p className="mt-2 text-sm text-slate-600">{text}</p>
                <p className="mt-4 text-sm font-medium text-navy">{data?.listingsByVertical[key] ?? 0} listings →</p>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { icon: BadgeCheck, t: 'Verified before listing', d: 'Facility licences, council registrations, AERB / PC-PNDT approvals and calibration are reviewed by HNW and tracked for expiry.' },
            { icon: ShieldCheck, t: 'Compliance-gated approvals', d: 'OT and staffing bookings cannot be approved until credentials, governance, staffing, equipment readiness and infection control are confirmed.' },
            { icon: FileSignature, t: 'Agreements, payments, settlement', d: 'Click-to-sign service agreements, advance payments, GST invoices, transparent refunds and provider settlements on a double-entry ledger.' },
          ].map(({ icon: Icon, t, d }) => (
            <Card key={t} className="p-6">
              <Icon className="h-6 w-6 text-navy" aria-hidden />
              <h3 className="mt-3 font-semibold text-navy">{t}</h3>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <Card className="flex flex-col items-start gap-4 bg-navy p-8 text-white ring-0 md:flex-row md:items-center md:justify-between">
          <div>
            <Building2 className="h-6 w-6 text-gold" aria-hidden />
            <h2 className="mt-3 text-xl font-semibold">Hospitals, labs, equipment owners, staffing agencies and doctors</h2>
            <p className="mt-1 max-w-2xl text-sm text-navy-100">Earn from idle capacity. Dedicated dashboards for requests, availability, bed census, contracts, settlements and analytics.</p>
          </div>
          <LinkButton href="/partner/register" variant="accent" size="lg">Become a partner</LinkButton>
        </Card>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-6 sm:px-6"><EmergencyNotice /></section>
    </div>
  );
}

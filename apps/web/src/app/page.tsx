'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight, BadgeCheck, BedDouble, Building2, ChevronRight, FileSignature, FlaskConical, HeartPulse, Hospital, Microscope, PlayCircle,
  Pill, ShieldCheck, ShoppingCart, Stethoscope, Syringe, Users, Video, Coins, Wallet,
} from 'lucide-react';
import { VERTICAL_LABELS } from '@hnw/validation';
import { api } from '@/lib/api';
import { LinkButton } from '@/components/link-button';
import { MembershipCard } from '@/components/membership-card';

const PILLARS = [
  { icon: Hospital, t: 'Quality Healthcare Network' },
  { icon: ShieldCheck, t: 'Financial & Insurance Solutions' },
  { icon: ShoppingCart, t: 'HNWmart Health & Lifestyle' },
  { icon: HeartPulse, t: 'Wellness & Fitness' },
  { icon: Users, t: 'For You & Your Family' },
];

const ECOSYSTEM = [
  { t: 'Hospitals & OPD', img: '/images/hospital.webp', icon: Building2, href: '/hospitals' },
  { t: 'Telemedicine', img: '/images/telemedicine.webp', icon: Video, href: '/telemedicine' },
  { t: 'Labs & Diagnostics', img: '/images/labs.webp', icon: Microscope, href: '/diagnostics' },
  { t: 'Pharmacy', img: '/images/pharmacy.webp', icon: Pill, href: '/pharmacy' },
  { t: 'HNWmart', img: '/images/hnwmart.webp', icon: ShoppingCart, href: '/mart' },
  { t: 'Wealth & Finance', img: '/images/wealth.webp', icon: Coins, href: '/wealth' },
];

const VERTICALS = [
  { key: 'OPERATION_THEATRE', img: '/images/operation-theatre.webp', icon: Syringe, text: 'Modular and day-care theatres for credentialed surgical teams — by the hour or per procedure.' },
  { key: 'MEDICAL_STAFFING', img: '/images/doctor.webp', icon: Stethoscope, text: 'Verified surgeons, anaesthesiologists, intensivists, nurses and home-care professionals.' },
  { key: 'HOSPITAL_BED', img: '/images/hospital-bed.webp', icon: BedDouble, text: 'Hospital-to-hospital transfers and admission requests — always verified by the hospital.' },
  { key: 'DIAGNOSTIC_CAPACITY', img: '/images/imaging.webp', icon: FlaskConical, text: 'Lab testing capacity, MRI/CT scanner time and medical equipment rental.' },
] as const;

const GOALS = [
  { icon: Users, v: '1,00,000+', l: 'Members (target 1M+)' },
  { icon: Hospital, v: '500+', l: 'Hospital partners' },
  { icon: Stethoscope, v: '2,000+', l: 'Doctors' },
  { icon: FlaskConical, v: '300+', l: 'Diagnostic centres' },
  { icon: ShoppingCart, v: '10,000+', l: 'HNWmart products' },
];

export default function Home() {
  const { data } = useQuery({ queryKey: ['stats'], queryFn: () => api<{ listingsByVertical: Record<string, number>; verifiedProviders: number; cities: string[] }>('/marketplace/stats') });
  return (
    <div className="overflow-x-hidden">
      {/* HERO */}
      <section className="relative isolate bg-gradient-to-br from-white via-white to-orange-50/40">
        <div className="absolute inset-y-0 right-0 -z-10 hidden w-[62%] lg:block">
          <Image src="/images/hero-family.webp" alt="A smiling multigenerational Indian family together at home" fill priority sizes="62vw" className="object-cover object-[60%_30%]" />
          <div className="absolute inset-0 bg-gradient-to-r from-white via-white/50 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-white to-transparent" />
        </div>
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:min-h-[560px] lg:grid-cols-2 lg:pb-24 lg:pt-20">
          <div className="animate-fade-up">
            <p className="text-sm font-bold uppercase tracking-[0.25em] text-navy">One card for</p>
            <h1 className="mt-3 text-5xl font-extrabold leading-[1.05] tracking-tight text-navy sm:text-6xl">
              Health <span className="text-orange">&amp; Wealth</span><br />Solutions
            </h1>
            <p className="mt-5 max-w-md text-lg text-slate-700">A global membership ecosystem for your health, wellness, financial needs and lifestyle.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="/register" variant="accent" size="lg" className="rounded-xl px-6 shadow-[0_10px_30px_-10px_rgba(240,120,40,0.8)]">Become a Member <ArrowRight className="h-4 w-4" /></LinkButton>
              <LinkButton href="/how-hnw-works" variant="secondary" size="lg" className="rounded-xl px-6"><PlayCircle className="h-5 w-5" /> How HNW Works</LinkButton>
            </div>
          </div>
          <div className="relative lg:min-h-[420px]">
            <div className="relative aspect-[4/3] overflow-hidden rounded-3xl lg:hidden">
              <Image src="/images/hero-family.webp" alt="" fill sizes="100vw" className="object-cover" />
            </div>
            <div className="absolute -bottom-6 left-1/2 w-[78%] max-w-sm -translate-x-1/2 lg:bottom-6 lg:left-auto lg:right-0 lg:w-[360px] lg:translate-x-0">
              <div className="relative lg:animate-float">
              <div className="absolute -inset-6 -z-10 rounded-[50%] border-2 border-orange/60 blur-[1px] [transform:rotateX(70deg)]" aria-hidden />
              <div className="absolute -inset-10 -z-10 rounded-full bg-orange/25 blur-3xl" aria-hidden />
              <MembershipCard tier="PLATINUM" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PILLARS */}
      <section className="relative z-10 mx-auto -mt-6 max-w-7xl px-4 sm:px-6">
        <div className="grid grid-cols-2 gap-y-4 rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/50 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-navy-100">
          {PILLARS.map(({ icon: Icon, t }) => (
            <div key={t} className="flex items-center gap-3 px-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-orange-50 text-orange ring-1 ring-orange-100"><Icon className="h-6 w-6" /></span>
              <span className="text-sm font-semibold leading-snug text-navy">{t}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ECOSYSTEM */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6">
        <h2 className="mx-auto max-w-2xl text-center text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">
          A Complete Ecosystem for a <span className="text-orange">Healthier, More Secure and Fulfilling Life</span>
        </h2>
        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {ECOSYSTEM.map(({ t, img, icon: Icon, href }) => (
            <Link key={t} href={href} className="group overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-navy-100/50 transition duration-300 hover:-translate-y-1 hover:shadow-lift">
              <div className="relative aspect-[4/3] overflow-hidden">
                <Image src={img} alt="" fill sizes="(min-width:1024px) 16vw, 45vw" className="object-cover transition duration-500 group-hover:scale-105" />
              </div>
              <div className="relative flex items-center justify-between px-4 pb-4 pt-7">
                <span className="absolute -top-6 left-4 grid h-11 w-11 place-items-center rounded-xl bg-white text-navy shadow-card ring-1 ring-navy-100"><Icon className="h-5 w-5" /></span>
                <span className="font-semibold text-navy">{t}</span>
                <ChevronRight className="h-4 w-4 text-orange transition group-hover:translate-x-1" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* LIVE MARKETPLACE */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-100"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Live now</p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-navy">Healthcare Infrastructure Marketplace</h2>
            <p className="mt-2 max-w-2xl text-slate-600">Hospitals, doctors, labs, equipment owners and staffing agencies share capacity — with licence checks, agreements, payments and settlement built in.</p>
          </div>
          <LinkButton href="/marketplace" className="rounded-xl">Explore marketplace <ArrowRight className="h-4 w-4" /></LinkButton>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {VERTICALS.map(({ key, img, icon: Icon, text }) => (
            <Link key={key} href={`/marketplace/search?vertical=${key}`} className="group relative isolate flex min-h-[340px] flex-col justify-end overflow-hidden rounded-3xl p-6 text-white shadow-card">
              <Image src={img} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className="-z-10 object-cover transition duration-700 group-hover:scale-105" />
              <div className="absolute inset-0 -z-10 bg-gradient-to-t from-navy-900 via-navy-900/70 to-navy-900/5" />
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/15 backdrop-blur ring-1 ring-white/25"><Icon className="h-5 w-5" /></span>
              <h3 className="mt-4 text-lg font-bold leading-tight">{VERTICAL_LABELS[key]}</h3>
              <p className="mt-1.5 text-sm text-navy-100">{text}</p>
              <p className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-gold-300">{data ? `${data.listingsByVertical[key] ?? 0} live listings` : 'View listings'} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></p>
            </Link>
          ))}
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            { icon: BadgeCheck, t: 'Verified before listing', d: 'Facility licences, council registrations and AERB / PC-PNDT approvals reviewed by HNW and tracked for expiry.' },
            { icon: ShieldCheck, t: 'Compliance-gated approvals', d: 'Credentials, clinical governance, staffing, equipment readiness and infection control confirmed before approval.' },
            { icon: FileSignature, t: 'Agreements to settlement', d: 'Service agreements, advance payments, GST invoices, transparent refunds and provider settlements.' },
          ].map(({ icon: Icon, t, d }) => (
            <div key={t} className="flex gap-4 rounded-2xl bg-white p-5 ring-1 ring-navy-100/60">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-navy text-white"><Icon className="h-5 w-5" /></span>
              <div><p className="font-semibold text-navy">{t}</p><p className="mt-1 text-sm text-slate-600">{d}</p></div>
            </div>
          ))}
        </div>
      </section>

      {/* MEMBERSHIP */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6">
        <div className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-navy-800 via-navy to-navy-900 px-6 py-12 sm:px-12">
          <div className="absolute -left-20 top-1/2 -z-10 h-72 w-[42rem] -translate-y-1/2 rounded-[50%] border-2 border-orange/50 [transform:rotate(-8deg)]" aria-hidden />
          <div className="absolute -right-24 -top-24 -z-10 h-72 w-72 rounded-full bg-orange/20 blur-3xl" aria-hidden />
          <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]">
            <div className="relative h-56 sm:h-64">
              {(['OXYGEN', 'SILVER', 'GOLD', 'PLATINUM', 'ELITE'] as const).map((t, i) => (
                <div key={t} className="absolute top-1/2 w-40 sm:w-48" style={{ left: `${i * 17}%`, transform: `translateY(-50%) rotate(${-14 + i * 3}deg) translateY(${(2 - Math.abs(2 - i)) * -10}px)`, zIndex: i }}>
                  <MembershipCard tier={t} compact />
                  {t === 'ELITE' && <span className="absolute -right-2 -top-3 rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-navy-900 shadow">Proposed</span>}
                </div>
              ))}
            </div>
            <div className="text-white">
              <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Choose Your HNW Membership</h2>
              <p className="mt-3 max-w-md text-lg text-navy-100">Exclusive benefits for your health, wealth, wellness and lifestyle needs.</p>
              <LinkButton href="/membership" variant="ghost" className="mt-6 rounded-xl px-6 text-white ring-2 ring-orange hover:bg-orange hover:text-white">Explore Membership Plans <ArrowRight className="h-4 w-4" /></LinkButton>
              <p className="mt-4 text-xs text-navy-300">Benefits depend on city, partner agreements and plan terms. Elite is a proposed tier and not yet available.</p>
            </div>
          </div>
        </div>
      </section>

      {/* GOALS */}
      <section className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        <div className="grid grid-cols-2 gap-6 rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/50 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-navy-100">
          {GOALS.map(({ icon: Icon, v, l }) => (
            <div key={l} className="flex items-center gap-3 lg:px-4">
              <Icon className="h-9 w-9 shrink-0 text-orange" strokeWidth={1.6} />
              <div><p className="text-2xl font-extrabold text-navy">{v}</p><p className="text-sm text-slate-600">{l}</p></div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-slate-500">Network goals for the HNW rollout — targets, not current figures.{data && ` Live today on the marketplace demo: ${data.verifiedProviders} verified sample providers in ${data.cities.length} cities.`}</p>
      </section>

      {/* PARTNER CTA */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6">
        <div className="grid overflow-hidden rounded-[2rem] bg-white shadow-card ring-1 ring-navy-100/50 lg:grid-cols-2">
          <div className="relative min-h-[260px]">
            <Image src="/images/doctor-clinic.webp" alt="A doctor in a modern clinic" fill sizes="50vw" className="object-cover object-top" />
          </div>
          <div className="flex flex-col justify-center p-8 sm:p-12">
            <p className="text-sm font-bold uppercase tracking-widest text-orange">For providers</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-navy">Turn idle capacity into revenue</h2>
            <p className="mt-3 text-slate-600">Hospitals, diagnostic labs, equipment owners, staffing agencies and independent doctors get a dedicated dashboard for listings, real-time availability, approvals, agreements, payments and analytics.</p>
            <ul className="mt-5 grid gap-2 text-sm text-navy sm:grid-cols-2">
              {['B2B hospital-to-hospital rentals', 'Hourly, daily, monthly & procedure pricing', 'Bed census & admission verification', 'Advance payments & settlements'].map((x) => <li key={x} className="flex items-center gap-2"><BadgeCheck className="h-4 w-4 text-orange" /> {x}</li>)}
            </ul>
            <div className="mt-7 flex flex-wrap gap-3">
              <LinkButton href="/partner/register" variant="accent" className="rounded-xl px-6">Become a partner</LinkButton>
              <LinkButton href="/partner" variant="secondary" className="rounded-xl px-6"><Wallet className="h-4 w-4" /> Provider portal</LinkButton>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpenCheck, ClipboardList, FileHeart, FlaskConical, FolderLock, Gift, Home, LineChart, ScanLine, Search, Share2, Stethoscope, Upload } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { LAB_ACTIVE, LAB_STATUS_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { useEntitlements, useMyLabBookings, type LabHit } from '@/lib/labs';
import { ClinicalNotice, LabCard } from '@/components/lab-ui';
import { GlassStat, IMG, PageHero } from '@/components/visuals';

const POPULAR = ['Complete blood count', 'Lipid profile', 'HbA1c', 'Thyroid', 'Vitamin D', 'Kidney function'];

export default function DiagnosticsHome() {
  const me = useMe().data;
  const labs = useQuery({ queryKey: ['labs', 'search', ''], queryFn: () => api<LabHit[]>('/labs') });
  const ent = useEntitlements(!!me);
  const mine = useMyLabBookings(!!me);
  const go = (href: string) => (me ? href : `/login?next=${encodeURIComponent(href)}`);
  const active = (mine.data ?? []).filter((b) => (LAB_ACTIVE as string[]).includes(b.status));
  const live = (ent.data?.items ?? []).filter((i) => i.live);
  return (
    <>
      <PageHero image={IMG.labs} eyebrow="Labs & diagnostics" title="Book lab tests and scans at verified labs" description="Compare tests and prices, book a home sample collection or a lab visit, and get your reports in your HNW medical records — shared only with the doctors you choose." priority>
        <form action="/diagnostics/tests" className="grid gap-2 rounded-3xl bg-white/95 p-2 shadow-lift sm:grid-cols-[1fr_auto]">
          <input name="q" aria-label="Search tests" placeholder="Search a test, e.g. lipid profile, HbA1c, MRI knee" className="rounded-2xl bg-transparent px-4 py-3 text-navy outline-none placeholder:text-slate-400" />
          <button className={buttonClass({ variant: 'accent' })}><Search className="h-4 w-4" /> Find tests</button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2">{POPULAR.map((p) => <Link key={p} href={`/diagnostics/tests?q=${encodeURIComponent(p)}`} className="rounded-full bg-white/10 px-3 py-1 text-xs text-white ring-1 ring-white/30 hover:bg-white/20">{p}</Link>)}</div>
        <div className="mt-6 flex flex-wrap gap-3">
          <GlassStat value={labs.data?.length ?? '—'} label="Verified labs" />
          <GlassStat value={labs.data ? labs.data.filter((l) => l.homeCollection).length : '—'} label="Offer home collection" />
          <GlassStat value={labs.data ? labs.data.filter((l) => l.modalities.length).length : '—'} label="Imaging centres" />
        </div>
      </PageHero>

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        {active.map((b) => (
          <Link key={b.id} href={`/diagnostics/bookings/${b.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-navy p-5 text-white shadow-card transition hover:bg-navy-600">
            <span className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange"><FlaskConical className="h-5 w-5" aria-hidden /></span>
              <span><span className="block font-semibold">{b.tests.join(', ')}</span><span className="text-sm text-white/70">{b.code} · {LAB_STATUS_LABEL[b.status]} · {fmtDateTime(b.startsAt)} · {b.lab.displayName}</span></span>
            </span>
            <span className="flex items-center gap-1 text-sm font-semibold">Track <ArrowRight className="h-4 w-4" /></span>
          </Link>
        ))}

        <nav aria-label="Diagnostics shortcuts" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { href: '/diagnostics/labs', label: 'Find a lab', hint: 'By city, test or scan', icon: Search, open: true },
            { href: '/diagnostics/tests', label: 'Test catalogue', hint: 'Compare prices', icon: ClipboardList, open: true },
            { href: '/diagnostics/home-collection', label: 'Home collection', hint: 'Sample taken at home', icon: Home, open: true },
            { href: '/diagnostics/imaging', label: 'MRI, CT & X-ray', hint: 'With a doctor’s prescription', icon: ScanLine, open: true },
            { href: '/diagnostics/free-tests', label: 'Member health checks', hint: 'Included with your card', icon: Gift },
            { href: '/diagnostics/test-orders', label: 'Doctor’s test orders', hint: 'Tests your doctor ordered', icon: Stethoscope },
            { href: '/diagnostics/bookings', label: 'My bookings', hint: 'Track samples & reports', icon: BookOpenCheck },
            { href: '/diagnostics/results', label: 'My results', hint: 'History & trends', icon: LineChart },
            { href: '/diagnostics/records', label: 'Medical records', hint: 'Your private vault', icon: FolderLock },
          ].map((a) => (
            <Link key={a.href} href={a.open ? a.href : go(a.href)} className="group flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange-600 transition group-hover:bg-orange group-hover:text-white"><a.icon className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0"><span className="block font-semibold text-navy">{a.label}</span><span className="block truncate text-xs text-slate-500">{a.hint}</span></span>
            </Link>
          ))}
        </nav>

        {me && live.length > 0 && (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-gold/20 via-amber-50 to-white p-6 ring-1 ring-gold/40">
            <div className="flex items-center gap-4">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gold text-white"><Gift className="h-6 w-6" aria-hidden /></span>
              <div>
                <p className="font-semibold text-navy">{live[0].title}</p>
                <p className="text-sm text-slate-600">{live[0].remaining ?? 'Unlimited'} left this {live[0].period.toLowerCase()} · at {live[0].lab?.displayName}{live[0].lab && `, ${live[0].lab.city}`}</p>
              </div>
            </div>
            <Link href="/diagnostics/free-tests" className={buttonClass({ variant: 'secondary' })}>Use my benefit</Link>
          </section>
        )}

        <section>
          <div className="mb-3 flex items-baseline justify-between"><h2 className="text-xl font-semibold text-navy">Labs near you</h2><Link href="/diagnostics/labs" className="text-sm font-medium text-orange-600 hover:underline">All labs</Link></div>
          {labs.isLoading ? <LoadingBlock rows={4} /> : labs.error ? <ErrorState error={labs.error} onRetry={() => labs.refetch()} /> : !labs.data!.length ? <EmptyState icon={<FlaskConical className="h-8 w-8" />} title="No labs yet" description="Labs appear once HNW has verified their licences." /> : (
            <div className="grid gap-4 lg:grid-cols-2">{labs.data!.slice(0, 4).map((l) => <LabCard key={l.id} l={l} />)}</div>
          )}
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {[
            { icon: Upload, title: 'Keep every record in one place', text: 'HNW lab reports are saved automatically. Upload prescriptions, discharge summaries and older reports too.', href: '/diagnostics/records/upload', cta: 'Upload a record' },
            { icon: Share2, title: 'Share only what you choose', text: 'Give a doctor access to chosen records for a set number of days. Take it back any time.', href: '/diagnostics/records/share', cta: 'Share with a doctor' },
            { icon: FileHeart, title: 'See who looked', text: 'Every view of your records by a doctor or lab is logged and shown to you.', href: '/diagnostics/records/consent-history', cta: 'Consent history' },
          ].map((c) => (
            <div key={c.title} className="rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/60">
              <c.icon className="h-6 w-6 text-orange" aria-hidden />
              <h3 className="mt-3 font-semibold text-navy">{c.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{c.text}</p>
              <Link href={go(c.href)} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-orange-600 hover:underline">{c.cta} <ArrowRight className="h-4 w-4" /></Link>
            </div>
          ))}
        </section>
        <ClinicalNotice />
        <p className="text-xs text-slate-500">All labs, tests, prices and reports in this demo are fictional sample data. <Badge tone="neutral">Sample</Badge></p>
      </div>
    </>
  );
}

'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ClipboardList, FileText, Gift, History, ListFilter, MessagesSquare, Repeat, ShieldAlert, Stethoscope, UserRoundSearch, Video } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { isActive, useMyConsults, useTeleBenefit, useTeleDoctors, KIND_LABEL } from '@/lib/tele';
import { ConsultBadge, DoctorCard, TeleUrgentNotice } from '@/components/tele-ui';
import { GlassStat, IMG, PageHero } from '@/components/visuals';

export default function TeleHome() {
  const me = useMe().data;
  const docs = useTeleDoctors();
  const specs = useQuery({ queryKey: ['tele', 'specialties'], queryFn: () => api<Array<{ slug: string; label: string; doctors: number; online: number }>>('/tele/specialties') });
  const mine = useMyConsults(!!me);
  const benefit = useTeleBenefit(!!me);
  const online = (docs.data ?? []).filter((d) => d.status === 'ONLINE' || d.status === 'BUSY');
  const active = (mine.data ?? []).filter((c) => isActive(c.status));
  const covered = new Set(benefit.data?.orgIds ?? []);
  const go = (href: string) => (me ? href : `/login?next=${encodeURIComponent(href)}`);
  return (
    <>
      <PageHero image={IMG.telemedicine} eyebrow="Telemedicine" title="Talk to a verified doctor in minutes" description="Video, audio or chat consultations with registered doctors. Get notes and a valid e-prescription where appropriate, and a free follow-up when your doctor asks for one." priority>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/telemedicine/available-doctors?status=ONLINE" className={buttonClass({ variant: 'accent', size: 'lg' })}><Video className="h-4 w-4" /> Consult a doctor now</Link>
          <Link href="/telemedicine/second-opinion" className="rounded-full px-5 py-3 text-sm font-semibold text-white ring-1 ring-white/40 transition hover:bg-white/10">Get a second opinion</Link>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <GlassStat value={docs.data ? online.length : '—'} label="Doctors online now" />
          <GlassStat value={specs.data?.length ?? '—'} label="Specialties" />
          <GlassStat value="24×7" label="Urgent help: call 112" />
        </div>
      </PageHero>

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        {active.map((c) => (
          <Link key={c.id} href={`/telemedicine/consultations/${c.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-navy p-5 text-white shadow-card transition hover:bg-navy-600">
            <span className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange"><Stethoscope className="h-5 w-5" aria-hidden /></span>
              <span><span className="block font-semibold">{KIND_LABEL[c.kind]} with {c.doctor.name}</span><span className="text-sm text-white/70">{c.status === 'WAITING' && c.queue ? `You are number ${c.queue.position} in the queue · about ${c.queue.waitMinutes} min` : c.status === 'WAITING' ? 'Waiting for the doctor' : c.status === 'IN_CALL' ? 'Your doctor is ready — join now' : 'The doctor is writing your notes'}</span></span>
            </span>
            <span className="flex items-center gap-3"><ConsultBadge status={c.status} /><ArrowRight className="h-5 w-5" aria-hidden /></span>
          </Link>
        ))}

        {benefit.data?.eligible && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 px-5 py-4 ring-1 ring-amber-200">
            <Gift className="h-5 w-5 text-orange-600" aria-hidden />
            <p className="text-sm text-navy"><span className="font-semibold">Your {benefit.data.tier} card includes {benefit.data.title?.toLowerCase()}.</span> {benefit.data.remaining ?? 'Unlimited'} left this year, with doctors from {benefit.data.partner}.</p>
          </div>
        )}

        <nav aria-label="Telemedicine" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { href: '/telemedicine/available-doctors', label: 'Available doctors', hint: 'Live status and wait times', icon: UserRoundSearch, open: true },
            { href: '/telemedicine/specialty-filter', label: 'Specialties', hint: 'Find the right doctor', icon: ListFilter, open: true },
            { href: '/telemedicine/consultation-history', label: 'My consultations', hint: 'Notes and history', icon: History },
            { href: '/telemedicine/e-prescription', label: 'e-Prescriptions', hint: 'View and print', icon: FileText },
            { href: '/telemedicine/follow-up', label: 'Follow-ups', hint: 'Free when your doctor asks', icon: Repeat },
            { href: '/telemedicine/second-opinion', label: 'Second opinion', hint: 'Written specialist review', icon: MessagesSquare, open: true },
            { href: '/telemedicine/consultation-history?tab=feedback', label: 'Rate a consultation', hint: 'Help others choose', icon: ClipboardList },
            { href: '/telemedicine/urgent-care-guidance', label: 'Urgent care guidance', hint: 'When not to wait', icon: ShieldAlert, open: true },
          ].map((a) => (
            <Link key={a.href} href={a.open ? a.href : go(a.href)} className="group flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange-600 transition group-hover:bg-orange group-hover:text-white"><a.icon className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0"><span className="block font-semibold text-navy">{a.label}</span><span className="block truncate text-xs text-slate-500">{a.hint}</span></span>
            </Link>
          ))}
        </nav>

        <TeleUrgentNotice />

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="text-xl font-semibold text-navy">Online now</h2>
            <Link href="/telemedicine/available-doctors" className="text-sm font-semibold text-orange-600 hover:underline">All doctors</Link>
          </div>
          <div className="mt-4">
            {docs.isLoading ? <LoadingBlock rows={4} /> : docs.error ? <ErrorState error={docs.error} onRetry={() => docs.refetch()} /> : online.length === 0 ? (
              <EmptyState icon={<Video className="h-8 w-8" />} title="No doctors are online right now" description="Book a scheduled consultation with a doctor who will be online later, or call 112 if it is urgent." action={<Link href="/telemedicine/available-doctors" className={buttonClass({ variant: 'secondary' })}>Book a time</Link>} />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{online.slice(0, 6).map((d) => <DoctorCard key={d.id} d={d} covered={covered.has(d.org.id) && !!benefit.data?.eligible} />)}</div>
            )}
          </div>
        </section>

        {specs.data && specs.data.length > 0 && (
          <section>
            <h2 className="text-xl font-semibold text-navy">Browse by specialty</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {specs.data.map((s) => (
                <Link key={s.slug} href={`/telemedicine/available-doctors?specialty=${s.slug}`} className="rounded-full bg-white px-4 py-2 text-sm text-navy shadow-card ring-1 ring-navy-100/60 transition hover:ring-orange">
                  {s.label} {s.online > 0 && <span className="ml-1 text-xs font-semibold text-emerald-700">{s.online} online</span>}
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="grid gap-4 rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/60 md:grid-cols-4">
          {[
            ['1', 'Choose a doctor', 'See who is online, the wait and the fee. Only doctors whose registration HNW has verified are listed.'],
            ['2', 'Tell us about the patient', 'Name, age and the problem. A parent or guardian joins for anyone under 18.'],
            ['3', 'Consult by video, audio or chat', 'Share reports during the call. You can revoke a shared report at any time.'],
            ['4', 'Notes and e-prescription', 'Medicines are limited by consultation type, as the telemedicine rules require.'],
          ].map(([n, t, d]) => (
            <div key={n}>
              <span className="grid h-9 w-9 place-items-center rounded-full bg-navy text-sm font-bold text-white">{n}</span>
              <h3 className="mt-3 font-semibold text-navy">{t}</h3>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
            </div>
          ))}
        </section>
        <p className="text-xs text-slate-500">All doctors, statuses and consultations in this demo are fictional sample data.</p>
      </div>
    </>
  );
}

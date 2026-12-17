'use client';
import Link from 'next/link';
import { ArrowRight, Baby, CalendarDays, ClipboardCheck, HeartHandshake, Lock, Ruler, School, ShieldCheck, Stethoscope } from 'lucide-react';
import { Card, CardBody, LoadingBlock, buttonClass } from '@hnw/ui';
import { ageLabel } from '@hnw/validation';
import { useMe } from '@/lib/session';
import { useChildren } from '@/lib/bsquare';
import { Avatar, BsqNav, ChildSafety } from '@/components/bsquare-ui';
import { GlassStat, IMG, PageHero } from '@/components/visuals';

const FEATURES = [
  { icon: Ruler, title: 'Growth records', text: 'Height and weight over time, from you and from school camps. Percentiles only ever come from a professional.' },
  { icon: Stethoscope, title: 'School screenings', text: 'Vision, hearing, dental and growth checks by verified professionals, with results sent only to you.' },
  { icon: ClipboardCheck, title: 'Milestones', text: 'Age-based checklists that help you notice things to raise with your doctor. No scores, no labels.' },
  { icon: CalendarDays, title: 'School calendar', text: 'Camp dates and school notices in one place, if you choose to receive them.' },
  { icon: HeartHandshake, title: 'Experts when needed', text: 'Book a paediatrician, dentist or eye doctor, and share a summary with a code you control.' },
  { icon: ShieldCheck, title: 'Built for child privacy', text: 'Nothing happens without your consent. No ads, no tracking, and never shared with sellers, banks or insurers.' },
];

export default function BsquareHome() {
  const me = useMe().data;
  const kids = useChildren(!!me);
  const list = kids.data?.children ?? [];
  return (
    <>
      <PageHero image={IMG.childPlay} eyebrow="BSquare by HNW" title="Your child’s health, in your hands" description="A private place for your child’s growth, school screenings and milestones — with your consent at every step, and verified professionals behind every result." priority>
        <div className="flex flex-wrap gap-3">
          <Link href={me ? '/bsquare/child-registration' : '/login?next=/bsquare/child-registration'} className={buttonClass({ variant: 'accent' })}><Baby className="h-4 w-4" /> Add your child</Link>
          {me && list.length > 0 && <Link href="/bsquare/health-dashboard" className={buttonClass({ variant: 'secondary', className: 'bg-white/10 text-white ring-white/25 hover:bg-white/20' })}>Open dashboard</Link>}
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <GlassStat value="0–17" label="Ages covered" />
          <GlassStat value="Parents only" label="Who sees results" />
          <GlassStat value="No ads" label="Ever, for children" />
        </div>
      </PageHero>
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        <BsqNav />
        {me && (kids.isLoading ? <LoadingBlock rows={2} /> : (
          <section className="space-y-3">
            {(kids.data?.invites.length ?? 0) > 0 && (
              <Card className="border-l-4 border-l-sky-500"><CardBody className="flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-sm"><School className="h-5 w-5 text-sky-600" /> <span><span className="font-semibold text-navy">{kids.data!.invites.length} school invitation{kids.data!.invites.length > 1 ? 's' : ''}</span> waiting for your mobile number.</span></p>
                <Link href="/bsquare/school-communications#invites" className="text-sm font-semibold text-orange-600 hover:underline">Review</Link>
              </CardBody></Card>
            )}
            {list.length ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((c) => (
                  <Link key={c.id} href={`/bsquare/health-dashboard?child=${c.id}`} className="group">
                    <Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-lift"><CardBody className="flex items-center gap-4">
                      <Avatar child={c} size="lg" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-navy">{c.name}</p>
                        <p className="text-sm text-slate-500">{ageLabel(c.ageMonths)} · {c.schools[0]?.school ?? 'No school linked'}</p>
                        <p className="mt-1 text-xs text-slate-400">{c.cardNumber}</p>
                      </div>
                      <ArrowRight className="h-5 w-5 text-slate-300 transition group-hover:text-orange" />
                    </CardBody></Card>
                  </Link>
                ))}
              </div>
            ) : (
              <Card><CardBody className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">You haven’t added a child yet.</p><Link href="/bsquare/child-registration" className={buttonClass({ variant: 'primary', size: 'sm' })}>Add a child</Link></CardBody></Card>
            )}
          </section>
        ))}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title}><CardBody className="space-y-2">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-sky-50 text-sky-600"><f.icon className="h-5 w-5" /></span>
              <h2 className="font-semibold text-navy">{f.title}</h2>
              <p className="text-sm text-slate-600">{f.text}</p>
            </CardBody></Card>
          ))}
        </section>
        <section className="grid gap-4 rounded-3xl bg-navy-50 p-6 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <p className="flex items-center gap-2 font-semibold text-navy"><Lock className="h-5 w-5" /> Our promises for children</p>
            <p className="mt-1 text-sm text-slate-600">India’s data protection law requires verifiable consent from a parent for a child’s data, and bans tracking and targeted ads aimed at children. BSquare is built around that.</p>
          </div>
          <ul className="grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
            {['Only a verified parent or guardian can add a child', 'Each use of data has its own consent you can withdraw', 'Schools see attendance and totals, never your child’s results', 'No disease prediction or automated diagnosis'].map((p) => <li key={p} className="flex gap-2 rounded-2xl bg-white p-3 shadow-sm"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" /> {p}</li>)}
          </ul>
        </section>
        <ChildSafety />
        <p className="text-sm text-slate-500">Are you a school? <Link href="/portal/school" className="font-semibold text-orange-600 hover:underline">Run health camps with BSquare</Link></p>
      </div>
    </>
  );
}

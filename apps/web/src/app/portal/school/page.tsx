'use client';
import Link from 'next/link';
import { CalendarDays, ClipboardCheck, Lock, ShieldAlert, Users } from 'lucide-react';
import { Card, CardBody, LoadingBlock } from '@hnw/ui';
import { useMe } from '@/lib/session';
import { LinkButton } from '@/components/link-button';
import { SCHOOL_KEY } from '@/components/bsquare-ui';
import { IMG, WelcomeBanner } from '@/components/visuals';

const STEPS = [
  { icon: Users, title: 'Invite families', text: 'Add students with a guardian’s mobile number. Each family gets a code; only that parent can link their child.' },
  { icon: ClipboardCheck, title: 'Parents consent', text: 'Parents decide on screening and school notices, and can change their mind at any time.' },
  { icon: CalendarDays, title: 'Run health camps', text: 'Invite a verified hospital, clinic or lab. Mark attendance on the day; doctors record and release results.' },
  { icon: ShieldAlert, title: 'Safeguard', text: 'Record concerns securely, refer them to the right authority, and keep a dated history.' },
];

export default function SchoolEntry() {
  const { data: me, isLoading } = useMe();
  const schools = me?.organizations.filter((o) => o.type === 'SCHOOL') ?? [];
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <WelcomeBanner image={IMG.kidsSmiling} eyebrow="HNW BSquare for schools" title="School health, with parents in control"
        description="Organise screening camps with verified doctors, keep parents informed, and see totals for planning — without ever holding a child’s health results. Free for schools."
        actions={isLoading ? null : me ? (
          schools.length ? <LinkButton href="/portal/school/overview" variant="accent">Open school portal</LinkButton> : <LinkButton href="/partner/register?type=SCHOOL" variant="accent">Register your school</LinkButton>
        ) : (
          <>
            <LinkButton href="/login?next=/portal/school/overview" variant="accent">Sign in</LinkButton>
            <LinkButton href="/register" variant="secondary">Create an account</LinkButton>
          </>
        )} />
      {isLoading ? <LoadingBlock rows={2} /> : me && schools.length > 0 && (
        <Card><CardBody className="space-y-2">
          <p className="text-sm font-semibold text-navy">Your schools</p>
          <ul className="divide-y divide-navy-50">{schools.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="font-medium">{s.displayName}</span> <span className="text-slate-500">· {s.city} · {s.verificationStatus.toLowerCase()} · {s.role.toLowerCase()}</span></span>
              <Link href="/portal/school/overview" onClick={() => localStorage.setItem(SCHOOL_KEY, s.id)} className="font-semibold text-orange-600 hover:underline">Open</Link>
            </li>
          ))}</ul>
        </CardBody></Card>
      )}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <Card key={s.title}><CardBody className="space-y-2">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-sky-50 text-sky-600"><s.icon className="h-5 w-5" /></span>
            <p className="text-xs font-semibold text-slate-500">Step {i + 1}</p>
            <h2 className="font-semibold text-navy">{s.title}</h2>
            <p className="text-sm text-slate-600">{s.text}</p>
          </CardBody></Card>
        ))}
      </section>
      <section className="flex gap-3 rounded-3xl bg-navy-50 p-5 text-sm text-slate-700">
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-navy" />
        <p><span className="font-semibold text-navy">Children’s data stays with parents.</span> Schools see who attended and totals across at least 5 children — never an individual child’s results. No advertising, ever. Schools need recognition or affiliation details and a UDISE+ code to be verified.</p>
      </section>
    </div>
  );
}

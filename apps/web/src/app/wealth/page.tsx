'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarClock, FileText, HeartPulse, PiggyBank, ShieldCheck, Target, UserRound } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, Stat, Table, Td } from '@hnw/ui';
import { APP_STATUS_LABEL, EVENT_KIND_LABEL, GOAL_KIND_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { IMG, WelcomeBanner, GlassStat } from '@/components/visuals';
import { LinkButton } from '@/components/link-button';
import { RegulatoryNote, STATUS_TONE, WealthNav, inr, inrShort, type Application } from '@/components/wealth-ui';

interface Dash {
  hasProfile: boolean; foirPct: number | null; saved: number; target: number; openApplications: number; activeLeads: number; activeBookings: number;
  goals: Array<{ id: string; name: string; kind: keyof typeof GOAL_KIND_LABEL; targetPaise: number; savedPaise: number; pct: number; monthlyPaise: number; targetDate: string }>;
  recentApplications: Application[]; cover: { health: number; life: number; policies: number; renewalsDue: number };
  events: Array<{ id: string; kind: keyof typeof EVENT_KIND_LABEL; amountPaise: number; reference: string; at: string; partner: string }>; live: Record<string, number>;
}

const TILES = [
  { href: '/wealth/loan-marketplace', title: 'Loans', text: 'Personal, medical and secured loans from RBI-regulated lenders.', img: IMG.loanDocuments, key: 'LOAN' },
  { href: '/wealth/insurance-marketplace', title: 'Insurance', text: 'Health, term life, accident and critical illness cover from IRDAI-registered insurers.', img: IMG.hospitalReception, key: 'INSURANCE' },
  { href: '/wealth/investment-opportunities', title: 'Savings & investing', text: 'Deposits and funds with clear risk labels. Nothing is guaranteed.', img: IMG.savingsPlant, key: 'INVESTMENT' },
  { href: '/wealth/advisor-booking', title: 'Talk to an adviser', text: 'Fee-only sessions with SEBI-registered advisers.', img: IMG.advisorMeeting, key: 'ADVISORY' },
];

function Body() {
  const q = useQuery({ queryKey: ['wealth', 'dash'], queryFn: () => api<Dash>('/wealth/dashboard') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="space-y-6">
      <WelcomeBanner image={IMG.wealth} eyebrow="Wealth & finance" title="Plan, protect and borrow wisely"
        description="Compare loans, insurance and savings from licensed partners, track your goals and keep every policy in one place."
        actions={<><LinkButton href="/wealth/calculators" variant="accent">Try the calculators</LinkButton><LinkButton href={d.hasProfile ? '/wealth/savings-goals' : '/wealth/financial-profile'} variant="secondary">{d.hasProfile ? 'Review my goals' : 'Set up my profile'}</LinkButton></>}
        aside={<div className="grid grid-cols-2 gap-2"><GlassStat label="Health cover" value={inrShort(d.cover.health)} /><GlassStat label="Life cover" value={inrShort(d.cover.life)} /><GlassStat label="Saved for goals" value={inrShort(d.saved)} /><GlassStat label="Open applications" value={d.openApplications} /></div>} />
      {!d.hasProfile && <Notice tone="info" title="Add your financial profile">It takes a minute and lets you check eligibility before you apply. It stays encrypted and is shared only with a partner you choose to apply to. <Link href="/wealth/financial-profile" className="font-semibold underline">Add it now</Link></Notice>}
      {d.cover.renewalsDue > 0 && <Notice tone="warning" title={`${d.cover.renewalsDue} ${d.cover.renewalsDue === 1 ? 'policy renews' : 'policies renew'} within 30 days`}>Renew on time to keep waiting-period credit. <Link href="/wealth/policy-vault" className="font-semibold underline">Open the policy vault</Link></Notice>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Goals on track" value={`${d.goals.filter((g) => g.pct >= 50).length} / ${d.goals.length}`} icon={<Target className="h-5 w-5" />} accent="gold" hint={`${inrShort(d.saved)} of ${inrShort(d.target)}`} />
        <Stat label="Policies" value={d.cover.policies} icon={<ShieldCheck className="h-5 w-5" />} hint="In your vault" />
        <Stat label="EMIs to income" value={d.foirPct == null ? '—' : `${d.foirPct}%`} icon={<PiggyBank className="h-5 w-5" />} tone={d.foirPct != null && d.foirPct > 50 ? 'alert' : 'default'} hint="Lenders usually stop at 50%" />
        <Stat label="Callbacks & sessions" value={d.activeLeads + d.activeBookings} icon={<CalendarClock className="h-5 w-5" />} hint="Waiting or booked" />
      </div>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Explore">
        {TILES.map((t) => (
          <Link key={t.href} href={t.href} className="group overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-navy-100 transition hover:-translate-y-0.5 hover:shadow-lift">
            <div className="relative h-32"><Image src={t.img} alt="" fill sizes="(min-width:1024px) 280px, 50vw" className="object-cover transition group-hover:scale-105" /></div>
            <div className="space-y-1 p-4">
              <p className="flex items-center justify-between font-semibold text-navy">{t.title} <ArrowRight className="h-4 w-4 text-orange transition group-hover:translate-x-0.5" /></p>
              <p className="text-sm text-slate-600">{t.text}</p>
              <p className="text-xs text-slate-500">{d.live[t.key] ?? 0} live from verified partners</p>
            </div>
          </Link>
        ))}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Savings goals" action={<Link href="/wealth/savings-goals" className="text-sm font-semibold text-orange-600 hover:underline">Manage</Link>} />
          <CardBody className="space-y-4">
            {!d.goals.length ? <EmptyState icon={<Target className="h-8 w-8" />} title="No goals yet" description="Start with an emergency fund of 3–6 months of expenses." /> : d.goals.slice(0, 4).map((g) => (
              <div key={g.id}>
                <div className="flex items-baseline justify-between gap-2 text-sm"><span className="font-medium text-navy">{g.name}</span><span className="text-slate-500">{inrShort(g.savedPaise)} of {inrShort(g.targetPaise)}</span></div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-navy-50" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100} aria-label={g.name}><div className="h-full rounded-full bg-gold-500" style={{ width: `${g.pct}%` }} /></div>
                <p className="mt-1 text-xs text-slate-500">{g.pct}% · about {inr(g.monthlyPaise)} a month to reach it by {fmtDate(g.targetDate)}</p>
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Applications" action={<Link href="/wealth/status" className="text-sm font-semibold text-orange-600 hover:underline">All</Link>} />
          <CardBody>
            {!d.recentApplications.length ? <EmptyState icon={<FileText className="h-8 w-8" />} title="No applications" description="When you apply for a loan, card or policy, you can follow it here." /> : (
              <ul className="divide-y divide-navy-50">{d.recentApplications.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <div><Link href={`/wealth/status?id=${a.id}`} className="font-medium text-navy hover:underline">{a.product.name}</Link><p className="text-xs text-slate-500">{a.code} · {a.product.partner.name}</p></div>
                  <Badge tone={STATUS_TONE[a.status]}>{APP_STATUS_LABEL[a.status as keyof typeof APP_STATUS_LABEL]}</Badge>
                </li>
              ))}</ul>
            )}
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader title="Recent money movements" description="Recorded by your partners. HNW never holds your money." action={<Link href="/wealth/transactions" className="text-sm font-semibold text-orange-600 hover:underline">All transactions</Link>} />
        <CardBody>
          {!d.events.length ? <EmptyState title="Nothing yet" description="Disbursals, premiums and claim payments will show here." /> : (
            <Table head={['Date', 'What', 'Partner', 'Amount', 'Reference']}>
              {d.events.map((e) => <tr key={e.id}><Td>{fmtDate(e.at)}</Td><Td>{EVENT_KIND_LABEL[e.kind]}</Td><Td>{e.partner}</Td><Td className="font-semibold">{inr(e.amountPaise)}</Td><Td className="font-mono text-xs">{e.reference}</Td></tr>)}
            </Table>
          )}
        </CardBody>
      </Card>
      <section className="grid gap-4 sm:grid-cols-3">
        {[[UserRound, 'Your profile is private', 'Income and EMIs are encrypted. A partner sees them only when you apply to that partner.'], [HeartPulse, 'Health stays separate', 'Insurers never see your HNW medical records. A health declaration goes only where you send it.'], [ShieldCheck, 'Licensed partners only', 'Every partner shows its RBI, IRDAI or SEBI registration and grievance officer.']].map(([Icon, t, s]) => {
          const I = Icon as typeof UserRound;
          return <Card key={t as string}><CardBody className="space-y-1.5"><I className="h-5 w-5 text-gold-700" /><p className="font-semibold text-navy">{t as string}</p><p className="text-sm text-slate-600">{s as string}</p></CardBody></Card>;
        })}
      </section>
    </div>
  );
}

export default function WealthHome() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <WealthNav />
      <RequireAuth>{() => <Body />}</RequireAuth>
      <RegulatoryNote />
    </div>
  );
}

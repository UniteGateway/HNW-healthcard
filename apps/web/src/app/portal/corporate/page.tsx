'use client';
import Link from 'next/link';
import { Building2, CheckCircle2, CreditCard, FileSpreadsheet, Gift, ShieldCheck } from 'lucide-react';
import { Card, CardBody, LoadingBlock } from '@hnw/ui';
import { useMe } from '@/lib/session';
import { LinkButton } from '@/components/link-button';
import { IMG, WelcomeBanner } from '@/components/visuals';

const STEPS = [
  { icon: Building2, title: 'Register your company', text: 'Create a company workspace and upload your business and GST registration. HNW verifies them, usually within two working days.' },
  { icon: CreditCard, title: 'Buy memberships in bulk', text: 'Choose a plan and the number of cards. Volume discounts apply from 10 cards, and you get a GST tax invoice.' },
  { icon: Gift, title: 'Assign or gift them', text: 'Add your employees, assign each a card, and send them their activation code. You can also gift cards to clients or partners.' },
  { icon: FileSpreadsheet, title: 'Track take-up, not health', text: 'See who activated their card and how benefits are used overall. Individual health information is never shared with you.' },
];

export default function CorporateLogin() {
  const { data: me, isLoading } = useMe();
  const corps = me?.organizations.filter((o) => o.type === 'CORPORATE') ?? [];
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <WelcomeBanner image={IMG.familyGenerations} eyebrow="HNW for companies" title="Health & Wealth memberships for your team"
        description="Give employees an HNW membership card with OPD visits, teleconsultations and health checks from verified providers, paid by your company and managed in one place."
        actions={isLoading ? null : me ? (
          corps.length ? <LinkButton href="/portal/corporate/dashboard" variant="accent">Open corporate dashboard</LinkButton> : <LinkButton href="/partner/register?type=CORPORATE" variant="accent">Register your company</LinkButton>
        ) : (
          <>
            <LinkButton href="/login?next=/portal/corporate/dashboard" variant="accent">Sign in</LinkButton>
            <LinkButton href="/register" variant="secondary">Create an account</LinkButton>
          </>
        )} />
      {isLoading ? <LoadingBlock rows={2} /> : me && corps.length > 0 && (
        <Card><CardBody className="space-y-2">
          <p className="text-sm font-semibold text-navy">Your company workspaces</p>
          <ul className="divide-y divide-navy-50">{corps.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="font-medium">{c.displayName}</span> <span className="text-slate-500">· {c.city} · {c.verificationStatus.toLowerCase()}</span></span>
              <Link href="/portal/corporate/dashboard" onClick={() => localStorage.setItem('hnw-corp-org', c.id)} className="font-semibold text-orange-600 hover:underline">Open</Link>
            </li>
          ))}</ul>
        </CardBody></Card>
      )}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <Card key={s.title}><CardBody className="space-y-2">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-orange-50 text-orange-600"><s.icon className="h-5 w-5" /></span>
            <p className="text-xs font-semibold text-slate-500">Step {i + 1}</p>
            <h2 className="font-semibold text-navy">{s.title}</h2>
            <p className="text-sm text-slate-600">{s.text}</p>
          </CardBody></Card>
        ))}
      </section>
      <section className="flex gap-3 rounded-3xl bg-navy-50 p-5 text-sm text-slate-700">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-navy" />
        <div className="space-y-1">
          <p className="font-semibold text-navy">Your employees’ privacy comes first</p>
          <p>Employees activate their card with their own HNW account and agree to you seeing only that they activated it. Benefit reports are counts, and any group smaller than 5 people is hidden so nobody can be singled out.</p>
          <p className="flex items-center gap-1.5 text-xs text-slate-500"><CheckCircle2 className="h-3.5 w-3.5" /> Prices are indicative until HNW approves them. Benefits depend on partner agreements in your city.</p>
        </div>
      </section>
    </div>
  );
}

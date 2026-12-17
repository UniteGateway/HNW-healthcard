'use client';
import Link from 'next/link';
import { BadgeCheck, FileSearch, Lock, Scale, Tags } from 'lucide-react';
import { Card, CardBody, LoadingBlock } from '@hnw/ui';
import { useMe } from '@/lib/session';
import { LinkButton } from '@/components/link-button';
import { FIN_KEY } from '@/components/finance-partner-ui';
import { IMG, WelcomeBanner } from '@/components/visuals';

const STEPS = [
  { icon: BadgeCheck, title: 'Get verified', text: 'Add your RBI, IRDAI, SEBI or AMFI registration and grievance officer. HNW checks them before anything goes live.' },
  { icon: Tags, title: 'Publish products', text: 'Loans with APR ranges and fees, insurance with exclusions and waiting periods, investments with a riskometer. HNW reviews each one.' },
  { icon: FileSearch, title: 'Receive consented applications', text: 'Members choose you and agree to share their details. You verify KYC and documents in one place.' },
  { icon: Scale, title: 'Decide and complete', text: 'Make an offer with a key fact statement or decline with a reason. Record disbursals, policies and claims.' },
];

export default function FinanceEntry() {
  const { data: me, isLoading } = useMe();
  const orgs = me?.organizations.filter((o) => o.type === 'FINANCIAL_PARTNER') ?? [];
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <WelcomeBanner image={IMG.advisorMeeting} eyebrow="HNW for banks, insurers and advisers" title="Reach members who asked to hear from you"
        description="Regulated lending, insurance and investment stay with you. HNW brings consenting members, clear disclosures and a shared workflow — and never shares anyone’s medical records."
        actions={isLoading ? null : me ? (
          orgs.length ? <LinkButton href="/portal/finance-partner/overview" variant="accent">Open partner portal</LinkButton> : <LinkButton href="/partner/register?type=FINANCIAL_PARTNER" variant="accent">Register as a partner</LinkButton>
        ) : (
          <>
            <LinkButton href="/login?next=/portal/finance-partner/overview" variant="accent">Sign in</LinkButton>
            <LinkButton href="/register" variant="secondary">Create an account</LinkButton>
          </>
        )} />
      {isLoading ? <LoadingBlock rows={2} /> : me && orgs.length > 0 && (
        <Card><CardBody className="space-y-2">
          <p className="text-sm font-semibold text-navy">Your workspaces</p>
          <ul className="divide-y divide-navy-50">{orgs.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="font-medium">{s.displayName}</span> <span className="text-slate-500">· {s.city} · {s.verificationStatus.toLowerCase()} · {s.role.toLowerCase()}</span></span>
              <Link href="/portal/finance-partner/overview" onClick={() => localStorage.setItem(FIN_KEY, s.id)} className="font-semibold text-orange-600 hover:underline">Open</Link>
            </li>
          ))}</ul>
        </CardBody></Card>
      )}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <Card key={s.title}><CardBody className="space-y-2">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-gold-50 text-gold-700"><s.icon className="h-5 w-5" /></span>
            <p className="text-xs font-semibold text-slate-500">Step {i + 1}</p>
            <h2 className="font-semibold text-navy">{s.title}</h2>
            <p className="text-sm text-slate-600">{s.text}</p>
          </CardBody></Card>
        ))}
      </section>
      <section className="flex gap-3 rounded-3xl bg-navy-50 p-5 text-sm text-slate-700">
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-navy" />
        <p><span className="font-semibold text-navy">Consent first.</span> You see a member’s contact details and application only after they choose you, and lose access when they withdraw. Products that promise guaranteed or risk-free returns are refused. HNW is not a lender, insurer or adviser and takes no money from members for your products.</p>
      </section>
    </div>
  );
}

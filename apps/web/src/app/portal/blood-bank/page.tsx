'use client';
import Link from 'next/link';
import { ClipboardCheck, Droplet, FlaskConical, Inbox, Megaphone, ShieldCheck } from 'lucide-react';
import { Card, CardBody, LoadingBlock } from '@hnw/ui';
import { useMe } from '@/lib/session';
import { LinkButton } from '@/components/link-button';
import { BB_KEY } from '@/components/blood-ui';
import { IMG, WelcomeBanner } from '@/components/visuals';

const STEPS = [
  { icon: ShieldCheck, title: 'Register and verify', text: 'Upload your blood centre licence (Form 28C/28E) and bio-medical waste authorisation. HNW checks them before you go live.' },
  { icon: Droplet, title: 'Keep stock live', text: 'Units appear in search only after tests clear, and drop out automatically when they expire or are reserved.' },
  { icon: Inbox, title: 'Answer requests', text: 'Accept to reserve compatible units — earliest expiry first — or decline with a reason. Optionally see willing donors.' },
  { icon: FlaskConical, title: 'Record donations and tests', text: 'Book donors in, record bags, enter TTI results. Reactive results stay confidential to your centre.' },
];

export default function BloodBankEntry() {
  const { data: me, isLoading } = useMe();
  const banks = me?.organizations.filter((o) => o.type === 'BLOOD_BANK') ?? [];
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <WelcomeBanner image={IMG.donorCheck} eyebrow="HNW for blood centres" title="Run your blood centre on HNW"
        description="Show live, tested stock to hospitals and families, receive structured requests with requisition details, schedule voluntary donors and drives, and keep testing records in one place. HNW charges blood centres nothing."
        actions={isLoading ? null : me ? (
          banks.length ? <LinkButton href="/portal/blood-bank/overview" variant="accent">Open blood centre dashboard</LinkButton> : <LinkButton href="/partner/register?type=BLOOD_BANK" variant="accent">Register a blood centre</LinkButton>
        ) : (
          <>
            <LinkButton href="/login?next=/portal/blood-bank/overview" variant="accent">Sign in</LinkButton>
            <LinkButton href="/register" variant="secondary">Create an account</LinkButton>
          </>
        )} />
      {isLoading ? <LoadingBlock rows={2} /> : me && banks.length > 0 && (
        <Card><CardBody className="space-y-2">
          <p className="text-sm font-semibold text-navy">Your blood centres</p>
          <ul className="divide-y divide-navy-50">{banks.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="font-medium">{c.displayName}</span> <span className="text-slate-500">· {c.city} · {c.verificationStatus.toLowerCase()}</span></span>
              <Link href="/portal/blood-bank/overview" onClick={() => localStorage.setItem(BB_KEY, c.id)} className="font-semibold text-orange-600 hover:underline">Open</Link>
            </li>
          ))}</ul>
        </CardBody></Card>
      )}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <Card key={s.title}><CardBody className="space-y-2">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-rose-50 text-rose-600"><s.icon className="h-5 w-5" /></span>
            <p className="text-xs font-semibold text-slate-500">Step {i + 1}</p>
            <h2 className="font-semibold text-navy">{s.title}</h2>
            <p className="text-sm text-slate-600">{s.text}</p>
          </CardBody></Card>
        ))}
      </section>
      <section className="flex gap-3 rounded-3xl bg-navy-50 p-5 text-sm text-slate-700">
        <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-navy" />
        <p><span className="font-semibold text-navy">Built around national rules.</span> Blood is never sold on HNW — centres show only their processing charges, paid at the centre. Donors are voluntary and unpaid, and you can’t demand replacement donors. <Megaphone className="inline h-3.5 w-3.5" /> Drives need a camp approval reference.</p>
      </section>
    </div>
  );
}

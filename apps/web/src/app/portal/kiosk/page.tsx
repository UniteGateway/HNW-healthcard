'use client';
import Link from 'next/link';
import { BadgeCheck, HeartPulse, Lock, ScanLine, Stethoscope } from 'lucide-react';
import { Card, CardBody, LoadingBlock } from '@hnw/ui';
import { useMe } from '@/lib/session';
import { LinkButton } from '@/components/link-button';
import { KIOSK_ORG_KEY } from '@/components/kiosk-ui';
import { IMG, WelcomeBanner } from '@/components/visuals';

const STEPS = [
  { icon: BadgeCheck, title: 'Check devices each morning', text: 'Run each device against its control. Only devices that pass today’s check and are within calibration can take readings.' },
  { icon: ScanLine, title: 'Scan the member’s card', text: 'The member reads and agrees to how their readings are used. You see only a masked name.' },
  { icon: HeartPulse, title: 'Take screening readings', text: 'Blood pressure, oxygen, sugar, temperature, weight and height — each flagged against published screening ranges.' },
  { icon: Stethoscope, title: 'Suggest a doctor when needed', text: 'You suggest; the member decides. Urgent readings go straight to emergency advice and 108.' },
];

export default function KioskWelcome() {
  const { data: me, isLoading } = useMe();
  const orgs = me?.organizations.filter((o) => o.type === 'KIOSK_OPERATOR') ?? [];
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <WelcomeBanner image={IMG.donorCheck} eyebrow="HNW health kiosks" title="Screening close to home, done properly"
        description="Calibrated devices, the member’s consent at every visit, and results that go to the member’s own record. A kiosk reading is a screening check — never a diagnosis."
        actions={isLoading ? null : me ? (
          orgs.length ? <LinkButton href="/portal/kiosk/operator-overview" variant="accent">Open kiosk portal</LinkButton> : <LinkButton href="/partner/register?type=KIOSK_OPERATOR" variant="accent">Become a kiosk operator</LinkButton>
        ) : (
          <>
            <LinkButton href="/login?next=/portal/kiosk/operator-overview" variant="accent">Operator sign in</LinkButton>
            <LinkButton href="/partner/register?type=KIOSK_OPERATOR" variant="secondary">Become a kiosk operator</LinkButton>
          </>
        )} />
      {isLoading ? <LoadingBlock rows={2} /> : me && orgs.length > 0 && (
        <Card><CardBody className="space-y-2">
          <p className="text-sm font-semibold text-navy">Your kiosk operators</p>
          <ul className="divide-y divide-navy-50">{orgs.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="font-medium">{s.displayName}</span> <span className="text-slate-500">· {s.city} · {s.verificationStatus.toLowerCase()} · {s.role.toLowerCase()}</span></span>
              <Link href="/portal/kiosk/operator-overview" onClick={() => localStorage.setItem(KIOSK_ORG_KEY, s.id)} className="font-semibold text-orange-600 hover:underline">Open</Link>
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
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-navy" />
        <p><span className="font-semibold text-navy">Fair by design.</span> Operators earn a flat fee per screening visit and a commission on memberships sold. Nothing depends on suggesting doctors, tests or products. Members’ readings are encrypted and visible to the operator only during the visit.</p>
      </section>
    </div>
  );
}

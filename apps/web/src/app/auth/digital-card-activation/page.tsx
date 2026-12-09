'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CreditCard } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { useMyMembership, fmtValid } from '@/lib/membership';
import { fmtDate } from '@/lib/format';
import { MembershipCard } from '@/components/membership-card';
import { Steps } from '@/components/checkout-steps';

function Activation() {
  const qc = useQueryClient();
  const q = useMyMembership();
  const [agree, setAgree] = useState(false);
  const act = useMutation({ mutationFn: () => api('/membership/activate', { method: 'POST' }), onSuccess: () => qc.invalidateQueries() });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const m = q.data;
  if (!m || m.status === 'PENDING_PAYMENT' || m.status === 'CANCELLED') return <EmptyState icon={<CreditCard className="h-8 w-8" />} title="Nothing to activate" description="Buy a membership first; your card can be activated after payment." action={<Link href="/membership/card-comparison" className={buttonClass()}>Choose a plan</Link>} />;
  const active = m.status === 'ACTIVE';
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2">
      <div className="relative mx-auto w-full max-w-md">
        <div aria-hidden className={`absolute -inset-6 rounded-[2rem] blur-2xl transition ${active ? 'bg-emerald-300/40' : 'bg-orange/25'}`} />
        <MembershipCard tier={m.plan.tier} holder={m.holderName} number={m.cardNumber} validThru={fmtValid(m.endsAt)} className={`relative transition duration-700 ${active ? '' : 'grayscale-[40%]'}`} />
      </div>
      <Card className="p-7">
        {active ? (
          <>
            <BadgeCheck className="h-12 w-12 text-emerald-500" aria-hidden />
            <h2 className="mt-3 text-2xl font-bold text-navy">Your {m.plan.name} card is active</h2>
            <p className="mt-1 text-sm text-slate-600">Valid until {fmtDate(m.endsAt)}. Show the QR code at partner desks to use your benefits.</p>
            <div className="mt-6 flex flex-wrap gap-2"><Link href="/membership/digital-card" className={buttonClass({ variant: 'accent' })}>Open digital card</Link><Link href="/member" className={buttonClass({ variant: 'secondary' })}>Go to my HNW</Link></div>
          </>
        ) : (
          <>
            <h2 className="text-2xl font-bold text-navy">Activate your digital card</h2>
            <p className="mt-1 text-sm text-slate-600">Your {m.plan.durationMonths}-month term starts the moment you activate.</p>
            <ul className="mt-4 space-y-1.5 text-sm text-slate-700">
              <li>• Card number ending {m.cardNumber.slice(-4)}, issued to {m.holderName}</li>
              <li>• Benefits are honoured only by partners with a signed, active agreement in {m.city}</li>
              <li>• Do not share your QR code; report a lost phone to support</li>
            </ul>
            <label className="mt-5 flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I have read the membership terms and understand that benefits depend on partner availability and are not emergency services.</label>
            {act.error && <Notice tone="danger" className="mt-4">{(act.error as Error).message}</Notice>}
            <Button variant="accent" className="mt-5 w-full" disabled={!agree} loading={act.isPending} onClick={() => act.mutate()}>Activate card</Button>
          </>
        )}
      </Card>
    </div>
  );
}

export default function ActivationPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Steps step={4} />
      <RequireAuth>{() => <Activation />}</RequireAuth>
    </div>
  );
}

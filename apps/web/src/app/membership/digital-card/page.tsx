'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CreditCard, ShieldCheck } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { useMyMembership, fmtValid } from '@/lib/membership';
import { fmtDate } from '@/lib/format';
import { MembershipCard } from '@/components/membership-card';
import { StatusBadge } from '@/components/status';

function DigitalCard() {
  const q = useMyMembership();
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const m = q.data;
  if (!m) return <EmptyState icon={<CreditCard className="h-8 w-8" />} title="No membership yet" description="Choose a plan to get your HNW digital card." action={<Link href="/membership/card-comparison" className={buttonClass()}>Compare cards</Link>} />;
  const active = m.status === 'ACTIVE';
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px] lg:items-start">
      <div className="space-y-6">
        <div className="mx-auto max-w-md"><MembershipCard tier={m.plan.tier} holder={m.holderName} number={m.cardNumber} validThru={fmtValid(m.endsAt)} /></div>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[['Status', <StatusBadge key="s" status={m.status} />], ['Tier', m.plan.name], ['City', m.city], ['Valid until', m.endsAt ? fmtDate(m.endsAt) : '—']].map(([k, v]) => (
            <div key={String(k)} className="rounded-2xl bg-white p-3 ring-1 ring-navy-100/60"><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-1 font-semibold text-navy">{v}</dd></div>
          ))}
        </dl>
        {m.status === 'PAID' && <Notice tone="warning" title="Card not active yet">Activate your card to start your membership term. <Link className="underline" href="/auth/digital-card-activation">Activate now</Link></Notice>}
        {m.status === 'EXPIRED' && <Notice tone="warning" title="Membership expired">Renew to use your benefits again. <Link className="underline" href="/membership/renewal">Renew</Link></Notice>}
      </div>
      <Card className="p-6 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Show at partner desks</p>
        <div className={`mx-auto mt-4 w-fit rounded-2xl bg-white p-4 ring-1 ring-navy-100 ${active ? '' : 'opacity-30 blur-[2px]'}`} aria-hidden={!active}>
          {origin && m.verifyToken ? <QRCodeSVG value={`${origin}/membership/qr-verification?t=${m.verifyToken}`} size={200} level="M" fgColor="#102A46" /> : <div className="h-[200px] w-[200px]" />}
        </div>
        <p className="mt-4 text-sm text-slate-600">{active ? 'A verified partner scans this code to confirm your membership and record benefits you use.' : 'The QR code works once your card is active.'}</p>
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-soft p-3 text-left text-xs text-slate-600"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />Partners see only your initials, tier, validity and the benefits they provide — never your contact details or health records.</p>
      </Card>
    </div>
  );
}

export default function DigitalCardPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Membership</p>
      <h1 className="mb-8 text-3xl font-bold tracking-tight text-navy">Digital card</h1>
      <RequireAuth>{() => <DigitalCard />}</RequireAuth>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { Clock, Landmark, Send, Wallet } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Stat } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { formatINR, fmtDate } from '@/lib/format';
import { usePayouts } from '@/lib/rewards';
import { LinkButton } from '@/components/link-button';
import { PAYOUT_LABEL, PAYOUT_TONE, RewardsShell, SampleNotice } from '@/components/rewards-ui';

function Inner() {
  const q = usePayouts();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const { balances: b, payouts } = q.data!;
  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-6 rounded-3xl bg-gradient-to-br from-navy-800 to-navy-900 p-7 text-white shadow-card sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-300">Ready to withdraw</p>
          <p className="mt-2 text-5xl font-bold tabular-nums" data-testid="available">{formatINR(Math.max(0, b.availablePaise))}</p>
          <p className="mt-2 text-sm text-white/70">Withdraw to your own bank account or UPI ID. The smallest withdrawal is ₹100.</p>
        </div>
        <LinkButton href="/rewards/withdrawal" variant="accent" size="lg">Withdraw</LinkButton>
      </section>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="On hold" value={formatINR(b.pendingPaise)} icon={<Clock className="h-5 w-5" />} hint="Waiting for refund or return windows" />
        <Stat label="Released in total" value={formatINR(b.earnedPaise)} icon={<Wallet className="h-5 w-5" />} />
        <Stat label="Being processed" value={formatINR(b.inProcessPaise)} icon={<Send className="h-5 w-5" />} />
        <Stat label="Withdrawn" value={formatINR(b.withdrawnPaise)} icon={<Landmark className="h-5 w-5" />} />
      </div>
      <Notice tone="info" title="This isn’t a wallet">Rewards can’t be spent on HNW, topped up or sent to someone else. HNW owes you the released amount until you withdraw it to an account in your name.</Notice>
      <Card>
        <CardHeader title="Recent withdrawals" action={<Link href="/rewards/payout-details" className="text-sm font-semibold text-orange-600 hover:underline">All withdrawals</Link>} />
        <CardBody>
          {!payouts.length ? <p className="text-sm text-slate-600">No withdrawals yet.</p> : (
            <ul className="divide-y divide-slate-100">{payouts.slice(0, 5).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"><span>{fmtDate(p.createdAt)} · {p.maskedTo}</span><span className="flex items-center gap-2"><Badge tone={PAYOUT_TONE[p.status]}>{PAYOUT_LABEL[p.status]}</Badge><span className="font-semibold tabular-nums">{formatINR(p.amountPaise)}</span></span></li>
            ))}</ul>
          )}
        </CardBody>
      </Card>
      <SampleNotice />
    </div>
  );
}

export default function RewardWallet() {
  return <RewardsShell title="Rewards balance" description="What you’ve earned, what’s on hold and what you’ve withdrawn."><RequireAuth>{() => <Inner />}</RequireAuth></RewardsShell>;
}

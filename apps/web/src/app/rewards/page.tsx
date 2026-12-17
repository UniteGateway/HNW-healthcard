'use client';
import Link from 'next/link';
import { ArrowRight, Gift, History, Megaphone, Scale, Share2, ShoppingBag, Target, Users, Wallet } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Stat } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { formatINR, fmtDate } from '@/lib/format';
import { useRewardsSummary } from '@/lib/rewards';
import { GlassStat, IMG, WelcomeBanner } from '@/components/visuals';
import { LinkButton } from '@/components/link-button';
import { CampaignCard, EntryBadge, FairPlayNote, Meter, SampleNotice } from '@/components/rewards-ui';

const TILES = [
  ['/rewards/referral-code', 'Your referral code', Gift], ['/rewards/share-link', 'Share your link', Share2], ['/rewards/referral-network', 'People you invited', Users],
  ['/rewards/conversion-status', 'Sign-up to reward', Target], ['/rewards/cashback-products', 'Products with cashback', ShoppingBag], ['/rewards/progress-meter', 'Progress meter', Target],
  ['/rewards/reward-calculation', 'How rewards are worked out', Scale], ['/rewards/payout-details', 'Withdrawals', Wallet], ['/rewards/transaction-history', 'Reward history', History],
] as const;

function Inner() {
  const q = useRewardsSummary();
  if (q.isLoading) return <div className="mx-auto max-w-6xl px-4 py-8"><LoadingBlock rows={6} /></div>;
  if (q.error) return <div className="mx-auto max-w-6xl px-4 py-8"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>;
  const s = q.data!;
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <WelcomeBanner image={IMG.community} eyebrow="Rewards & referrals" title="Invite friends. Earn transparent, capped rewards."
        description="Earn when friends you invite buy a paid membership, and get cashback on eligible HNWmart orders. Every campaign shows its budget and its terms."
        actions={<><LinkButton href="/rewards/share-link" variant="accent">Invite friends</LinkButton><LinkButton href="/rewards/withdrawal" variant="secondary">Withdraw</LinkButton></>}
        aside={<div className="grid grid-cols-3 gap-2"><GlassStat label="Ready to withdraw" value={formatINR(Math.max(0, s.balances.availablePaise))} /><GlassStat label="On hold" value={formatINR(s.balances.pendingPaise)} /><GlassStat label="Qualified friends" value={s.referrals.qualified} /></div>} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Your code" value={<span className="font-mono tracking-wider">{s.code}</span>} icon={<Gift className="h-5 w-5" />} hint="Share it with friends" />
        <Stat label="Friends signed up" value={s.referrals.total} icon={<Users className="h-5 w-5" />} hint={`${s.referrals.joined} haven’t bought a membership yet`} />
        <Stat label="Withdrawn so far" value={formatINR(s.balances.withdrawnPaise)} icon={<Wallet className="h-5 w-5" />} />
        <Stat label="Being processed" value={formatINR(s.balances.inProcessPaise)} icon={<History className="h-5 w-5" />} tone={s.balances.inProcessPaise ? 'alert' : 'default'} />
      </div>

      <section aria-labelledby="running" className="space-y-3">
        <div className="flex items-center justify-between"><h2 id="running" className="text-xl font-semibold text-navy">Running campaigns</h2><Link href="/rewards/campaign-details" className="text-sm font-semibold text-orange-600 hover:underline">All campaigns</Link></div>
        {!s.campaigns.length ? <EmptyState icon={<Megaphone className="h-8 w-8" />} title="No campaigns right now" description="When HNW runs a referral or cashback campaign, it appears here with its budget and terms." /> : (
          <div className="grid gap-4 md:grid-cols-3">{s.campaigns.map((c) => <CampaignCard key={c.id} c={c} />)}</div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Your referral targets" description="Campaigns where cashback unlocks once enough friends join." action={<Link href="/rewards/progress-meter" className="text-sm font-semibold text-orange-600 hover:underline">Details</Link>} />
          <CardBody className="space-y-4">
            {!s.enrollments.length ? <p className="text-sm text-slate-600">You haven’t joined a referral-unlock campaign. <Link className="font-semibold text-orange-600 hover:underline" href="/rewards/campaign-details">See campaigns</Link></p> : s.enrollments.map((e) => (
              <div key={e.id} className="space-y-2">
                <p className="text-sm font-medium text-navy">{e.campaign.name}</p>
                <Meter value={e.progress.done} max={e.progress.required} label={`${e.progress.done} of ${e.progress.required} friends · ${e.status === 'EXPIRED' ? 'ended' : `until ${fmtDate(e.deadline)}`}`} tone={e.progress.met ? 'green' : 'orange'} />
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent rewards" action={<Link href="/rewards/transaction-history" className="text-sm font-semibold text-orange-600 hover:underline">History</Link>} />
          <CardBody>
            {!s.recent.length ? <p className="text-sm text-slate-600">No rewards yet. Invite a friend to get started.</p> : (
              <ul className="divide-y divide-slate-100">{s.recent.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <Link href={`/rewards/reward-calculation?code=${e.code}`} className="min-w-0 hover:underline"><span className="block truncate text-navy">{e.description}</span><span className="text-xs text-slate-500">{e.kindLabel} · {fmtDate(e.createdAt)}</span></Link>
                  <span className="flex shrink-0 items-center gap-2"><EntryBadge status={e.status} /><span className="font-semibold tabular-nums">{formatINR(e.amountPaise)}</span></span>
                </li>
              ))}</ul>
            )}
          </CardBody>
        </Card>
      </div>

      <nav aria-label="Rewards screens" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TILES.map(([href, label, Icon]) => (
          <Link key={href} href={href} className="group flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100 transition hover:ring-orange-200">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-50 text-orange-600"><Icon className="h-5 w-5" aria-hidden /></span>
            <span className="flex-1 text-sm font-medium text-navy">{label}</span>
            <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-orange-600" aria-hidden />
          </Link>
        ))}
      </nav>
      <FairPlayNote />
      <SampleNotice />
    </div>
  );
}

export default function RewardsHome() {
  return <RequireAuth>{() => <Inner />}</RequireAuth>;
}

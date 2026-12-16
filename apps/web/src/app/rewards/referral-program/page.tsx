'use client';
import { Gift, ShoppingCart, UserPlus } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { useRewardsSummary } from '@/lib/rewards';
import { LinkButton } from '@/components/link-button';
import { CampaignCard, FairPlayNote, RewardsShell, SampleNotice } from '@/components/rewards-ui';

function Inner() {
  const q = useRewardsSummary();
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data!;
  const bonus = s.campaigns.find((c) => c.kind === 'REFERRAL_BONUS');
  const steps = [
    { icon: UserPlus, title: 'Your friend signs up with your code', body: 'They enter your code or open your link when creating their account.' },
    { icon: ShoppingCart, title: 'They buy a paid membership', body: 'Signing up alone doesn’t count. The referral qualifies only when they pay for a membership themselves.' },
    { icon: Gift, title: 'Your reward is released', body: bonus ? `After a ${bonus.holdDays}-day hold for refunds, ${formatINR(bonus.referrerBonusPaise ?? 0)} is ready to withdraw.` : 'When a referral campaign is running, the bonus is ready after a short hold for refunds.' },
  ];
  return (
    <div className="space-y-6">
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map((st, i) => (
          <li key={st.title} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-50 text-orange-600"><st.icon className="h-5 w-5" aria-hidden /></span>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Step {i + 1}</p>
            <h2 className="mt-1 font-semibold text-navy">{st.title}</h2>
            <p className="mt-1 text-sm text-slate-600">{st.body}</p>
          </li>
        ))}
      </ol>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
        {bonus ? <CampaignCard c={bonus} cta={<LinkButton href="/rewards/share-link" size="sm" variant="accent">Invite friends</LinkButton>} /> : (
          <Card><CardHeader title="No referral bonus running" description="You can still invite friends. When HNW starts a referral campaign, qualifying referrals made during it are rewarded." /></Card>
        )}
        <Card>
          <CardHeader title="Your invitations" />
          <CardBody className="space-y-3 text-sm">
            <p className="flex justify-between"><span>Your code</span><span className="font-mono font-semibold tracking-wider text-navy">{s.code}</span></p>
            <p className="flex justify-between"><span>Signed up</span><span className="font-semibold">{s.referrals.total}</span></p>
            <p className="flex justify-between"><span>Qualified</span><span className="font-semibold text-emerald-700">{s.referrals.qualified}</span></p>
            <div className="flex flex-wrap gap-2 pt-2">
              <LinkButton href="/rewards/referral-code" size="sm" variant="secondary">Code</LinkButton>
              <LinkButton href="/rewards/referral-network" size="sm" variant="secondary">People</LinkButton>
              <LinkButton href="/rewards/conversion-status" size="sm" variant="secondary">Status</LinkButton>
              <LinkButton href="/rewards/qualifying-referrals" size="sm" variant="secondary">Qualified</LinkButton>
            </div>
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader title="What doesn’t count" />
        <CardBody>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>Referring yourself, or a second account using your own mobile number.</li>
            <li>People your friends invite. You’re only rewarded for people you invite directly.</li>
            <li>Friends who sign up but don’t buy a paid membership, or whose payment is refunded.</li>
            <li>Referrals after the campaign’s budget has run out. The budget left is always shown.</li>
            <li>Many sign-ups in a short time are held for a check by HNW before they count.</li>
          </ul>
        </CardBody>
      </Card>
      <FairPlayNote />
      <SampleNotice />
    </div>
  );
}

export default function ReferralProgram() {
  return <RewardsShell title="Refer a friend" description="Single-level and transparent: you earn when a friend you invite buys a paid membership."><RequireAuth>{() => <Inner />}</RequireAuth></RewardsShell>;
}

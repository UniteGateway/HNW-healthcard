'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Target } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, cn } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { formatINR, fmtDate } from '@/lib/format';
import { useRewardsSummary } from '@/lib/rewards';
import { LinkButton } from '@/components/link-button';
import { Meter, ReferralSteps, RewardsShell } from '@/components/rewards-ui';

function Inner() {
  const focus = useSearchParams().get('campaign');
  const q = useRewardsSummary();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data!;
  const unlock = s.campaigns.filter((c) => c.kind === 'REFERRAL_UNLOCK' && c.open && !s.enrollments.some((e) => e.campaign.code === c.code));
  return (
    <div className="space-y-6">
      {!s.enrollments.length ? (
        <EmptyState icon={<Target className="h-8 w-8" />} title="You haven’t joined a referral target" description="Some campaigns unlock cashback when enough friends you invite buy a paid membership." action={unlock[0] ? <LinkButton href={`/rewards/campaign-details?id=${unlock[0].code}`} variant="accent">See {unlock[0].name}</LinkButton> : undefined} />
      ) : s.enrollments.map((e) => (
        <Card key={e.id} className={cn(focus === e.campaign.code && 'ring-2 ring-orange-300')}>
          <CardHeader title={e.campaign.name} description={e.campaign.headline} action={<Badge tone={e.status === 'MET' ? 'success' : e.status === 'EXPIRED' ? 'neutral' : 'warning'}>{e.status === 'MET' ? 'Unlocked' : e.status === 'EXPIRED' ? 'Ended' : 'In progress'}</Badge>} />
          <CardBody className="grid gap-6 md:grid-cols-2">
            <div className="space-y-4">
              <div className="flex items-baseline gap-2"><span className="text-5xl font-bold tabular-nums text-navy">{e.progress.done}</span><span className="text-lg text-slate-500">of {e.progress.required} friends</span></div>
              <ReferralSteps progress={e.progress} />
              <p className="text-sm text-slate-600">{e.status === 'MET' ? `Reached on ${fmtDate(e.metAt)}. Cashback is released after each order’s return window.` : e.status === 'EXPIRED' ? 'The window closed before the target was reached, so the cashback wasn’t unlocked.' : `${e.progress.remaining} more qualified ${e.progress.remaining === 1 ? 'friend' : 'friends'} needed by ${fmtDate(e.deadline)}.`}</p>
            </div>
            <div className="space-y-4 rounded-2xl bg-slate-50 p-4">
              <Meter value={e.earnedPaise} max={e.reservedPaise || 1} label={`${formatINR(e.earnedPaise)} of ${formatINR(e.reservedPaise)} cashback collected`} tone="green" />
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-slate-500">Joined</dt><dd className="font-medium">{fmtDate(e.joinedAt)}</dd></div>
                <div><dt className="text-xs text-slate-500">Deadline</dt><dd className="font-medium">{fmtDate(e.deadline)}</dd></div>
                <div><dt className="text-xs text-slate-500">Reserved for you</dt><dd className="font-medium">{formatINR(e.reservedPaise)}</dd></div>
                <div><dt className="text-xs text-slate-500">Counts</dt><dd className="font-medium">{e.campaign.category ?? 'All HNWmart orders'}</dd></div>
              </dl>
              {e.status === 'ACTIVE' && <LinkButton href="/rewards/share-link" size="sm" variant="accent">Invite friends</LinkButton>}
            </div>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

export default function ProgressMeter() {
  return <RewardsShell title="Progress meter" description="Your progress towards referral targets that unlock cashback."><RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={3} />}><Inner /></Suspense>}</RequireAuth></RewardsShell>;
}

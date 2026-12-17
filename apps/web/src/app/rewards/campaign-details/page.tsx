'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, Tabs } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { formatINR, fmtDate } from '@/lib/format';
import { pctLabel, type EnrollmentView, type RewardCampaignView } from '@/lib/rewards';
import { LinkButton } from '@/components/link-button';
import { BudgetLine, CampaignCard, FairPlayNote, Meter, ReferralSteps, RewardsShell, SampleNotice } from '@/components/rewards-ui';

type Detail = RewardCampaignView & { mine: { earnedPaise: number; capLeftPaise: number; enrollment: EnrollmentView | null } | null };

function List() {
  const [tab, setTab] = useState('running');
  const q = useQuery({ queryKey: ['rewards', 'campaigns'], queryFn: () => api<RewardCampaignView[]>('/rewards/campaigns') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const running = q.data!.filter((c) => c.open);
  const closed = q.data!.filter((c) => !c.open);
  const rows = tab === 'running' ? running : closed;
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[{ value: 'running', label: 'Running', count: running.length }, { value: 'closed', label: 'Paused or ended', count: closed.length }]} />
      {!rows.length ? <EmptyState icon={<Megaphone className="h-8 w-8" />} title={tab === 'running' ? 'No campaigns running' : 'No past campaigns'} /> : <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{rows.map((c) => <CampaignCard key={c.id} c={c} />)}</div>}
    </div>
  );
}

function Detail({ code }: { code: string }) {
  const me = useMe().data;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['rewards', 'campaign', code, !!me], queryFn: () => api<Detail>(`/rewards/campaigns/${code}`) });
  const join = useMutation({ mutationFn: () => api(`/rewards/campaigns/${code}/join`, { method: 'POST' }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['rewards'] }); } });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data!;
  const facts: Array<[string, string]> = [
    ['Type', c.kind === 'REFERRAL_BONUS' ? 'Referral bonus' : c.kind === 'CASHBACK' ? 'HNWmart cashback' : 'Cashback unlocked by referrals'],
    ['Runs', `${fmtDate(c.startsAt)} – ${fmtDate(c.endsAt)}`],
    ...(c.referrerBonusPaise ? [['You get per qualified friend', formatINR(c.referrerBonusPaise)] as [string, string]] : []),
    ...(c.refereeBonusPaise ? [['Your friend gets', formatINR(c.refereeBonusPaise)] as [string, string]] : []),
    ...(c.cashbackBps ? [['Cashback', `${pctLabel(c.cashbackBps)} of what you pay${c.category ? ` for ${c.category}` : ''}`] as [string, string]] : []),
    ...(c.requiredReferrals ? [['Friends needed', `${c.requiredReferrals} qualified within ${c.windowDays} days of joining`] as [string, string]] : []),
    ['Most you can earn', formatINR(c.perMemberCapPaise)],
    ['Held before you can withdraw', c.kind === 'REFERRAL_BONUS' ? `${c.holdDays} days` : 'Until the order’s return window closes'],
  ];
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader title={c.name} description={c.summary} action={<div className="flex gap-2">{!c.open && <Badge tone="neutral">{c.closedReason}</Badge>}{c.isDemo && <Badge tone="neutral">Sample</Badge>}</div>} />
          <CardBody className="space-y-5">
            <dl className="grid gap-3 sm:grid-cols-2">{facts.map(([k, v]) => <div key={k} className="rounded-2xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-0.5 font-semibold text-navy">{v}</dd></div>)}</dl>
            <BudgetLine c={c} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Full terms" />
          <CardBody><p className="whitespace-pre-line text-sm leading-relaxed text-slate-700" data-testid="campaign-terms">{c.termsText}</p></CardBody>
        </Card>
        <FairPlayNote />
      </div>
      <div className="space-y-6">
        <Card>
          <CardHeader title="You and this campaign" />
          <CardBody className="space-y-4 text-sm">
            {!me ? <p>Sign in to see your progress. <Link href="/login" className="font-semibold text-orange-600 hover:underline">Sign in</Link></p> : (
              <>
                <p className="flex justify-between"><span>Earned so far</span><span className="font-semibold">{formatINR(c.mine?.earnedPaise ?? 0)}</span></p>
                <Meter value={c.mine?.earnedPaise ?? 0} max={c.perMemberCapPaise} label={`${formatINR(c.mine?.capLeftPaise ?? c.perMemberCapPaise)} left of your ${formatINR(c.perMemberCapPaise)} cap`} tone="green" />
                {c.kind === 'REFERRAL_UNLOCK' && (c.mine?.enrollment ? (
                  <div className="space-y-2 rounded-2xl bg-navy-50 p-4">
                    <p className="font-semibold text-navy">{c.mine.enrollment.progress.met ? 'Target reached — cashback unlocked' : `Invite ${c.mine.enrollment.progress.remaining} more by ${fmtDate(c.mine.enrollment.deadline)}`}</p>
                    <ReferralSteps progress={c.mine.enrollment.progress} />
                    <p className="text-xs text-slate-600">{formatINR(c.mine.enrollment.reservedPaise)} is reserved for you. Orders placed from {fmtDate(c.mine.enrollment.joinedAt)} to {fmtDate(c.mine.enrollment.deadline)} count.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {join.error && <Notice tone="danger">{(join.error as Error).message}</Notice>}
                    <Button variant="accent" className="w-full" loading={join.isPending} disabled={!c.open} onClick={() => join.mutate()}>Join and reserve {formatINR(c.perMemberCapPaise)}</Button>
                    <p className="text-xs text-slate-500">Joining is free. Cashback is paid only if you reach the referral target; otherwise nothing is paid and nothing is owed.</p>
                  </div>
                ))}
                {c.kind === 'REFERRAL_BONUS' && <LinkButton href="/rewards/share-link" variant="accent" className="w-full">Invite friends</LinkButton>}
                {c.kind === 'CASHBACK' && <LinkButton href="/rewards/cashback-products" variant="accent" className="w-full">See eligible products</LinkButton>}
              </>
            )}
          </CardBody>
        </Card>
        <SampleNotice />
      </div>
    </div>
  );
}

function Inner() {
  const id = useSearchParams().get('id');
  return id ? <Detail code={id} /> : <List />;
}

export default function CampaignDetails() {
  return <RewardsShell title="Campaigns" description="Every campaign shows its budget, caps, dates and full terms before you take part."><Suspense fallback={<LoadingBlock rows={4} />}><Inner /></Suspense></RewardsShell>;
}

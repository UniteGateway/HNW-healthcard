'use client';
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { formatINR, fmtDate } from '@/lib/format';
import { pctLabel, type EntryView } from '@/lib/rewards';
import { EntryBadge, RewardsShell } from '@/components/rewards-ui';

type Calc = { rule?: string; orderCode?: string; basePaise?: number; cashbackBps?: number; category?: string | null; formulaPaise?: number; grantedPaise?: number; limitedBy?: string; memberCapPaise?: number; reservedPaise?: number; reducedFromPaise?: number; reducedReason?: string; dispute?: string; note?: string };
type Detail = EntryView & { calculation: Calc; campaign: { code: string; name: string; headline: string; holdDays: number } | null };

const LIMIT: Record<string, string> = { NONE: 'Not limited', MEMBER_CAP: 'Limited by your cap in this campaign', BUDGET: 'Limited by the campaign budget left at the time' };

function One({ code }: { code: string }) {
  const q = useQuery({ queryKey: ['rewards', 'entry', code], queryFn: () => api<Detail>(`/rewards/entries/${code}`) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data!;
  const c = e.calculation ?? {};
  const rows: Array<[string, string]> = [];
  if (c.rule) rows.push(['Campaign rule', c.rule]);
  if (c.orderCode) rows.push(['Order', c.orderCode]);
  if (c.basePaise !== undefined) rows.push([`Paid for ${c.category ?? 'eligible items'} after coupons and refunds`, formatINR(c.basePaise)]);
  if (c.cashbackBps) rows.push(['Cashback rate', pctLabel(c.cashbackBps)]);
  if (c.formulaPaise !== undefined) rows.push(['Worked out', formatINR(c.formulaPaise)]);
  if (c.limitedBy) rows.push(['Limit', LIMIT[c.limitedBy] ?? c.limitedBy]);
  if (c.memberCapPaise) rows.push(['Your cap in this campaign', formatINR(c.memberCapPaise)]);
  if (c.reducedFromPaise) rows.push(['Reduced from', `${formatINR(c.reducedFromPaise)} — ${c.reducedReason}`]);
  if (c.dispute) rows.push(['Dispute', `${c.dispute}: ${c.note ?? ''}`]);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
      <Card>
        <CardHeader title={e.description} description={`${e.kindLabel} · ${e.code}`} action={<EntryBadge status={e.status} />} />
        <CardBody>
          <dl className="divide-y divide-slate-100 text-sm">{rows.map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-2 py-2.5"><dt className="text-slate-600">{k}</dt><dd className="font-medium text-navy">{v}</dd></div>)}
            <div className="flex justify-between gap-2 py-3 text-base"><dt className="font-semibold text-navy">Your reward</dt><dd className="font-bold tabular-nums text-navy">{formatINR(e.amountPaise)}</dd></div>
          </dl>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="When" />
        <CardBody className="space-y-2 text-sm">
          <p className="flex justify-between"><span>Added</span><span>{fmtDate(e.createdAt)}</span></p>
          {e.status === 'PENDING' && <p className="flex justify-between"><span>Ready from</span><span>{fmtDate(e.releaseAt)}</span></p>}
          {e.releasedAt && <p className="flex justify-between"><span>Released</span><span>{fmtDate(e.releasedAt)}</span></p>}
          {e.reversedAt && <p className="text-slate-700">Cancelled on {fmtDate(e.reversedAt)}: {e.reverseReason}</p>}
          {e.campaign && <p className="pt-2"><Link className="font-semibold text-orange-600 hover:underline" href={`/rewards/campaign-details?id=${e.campaign.code}`}>{e.campaign.name} terms</Link></p>}
          <p className="pt-2 text-xs text-slate-500">Think this is wrong? <Link href={`/rewards/disputes?ref=${e.code}`} className="font-semibold text-orange-600 hover:underline">Raise a dispute</Link></p>
        </CardBody>
      </Card>
    </div>
  );
}

function Explainer() {
  const q = useQuery({ queryKey: ['rewards', 'entries', 'ALL'], queryFn: () => api<EntryView[]>('/rewards/entries') });
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="How rewards are worked out" />
        <CardBody className="space-y-3 text-sm text-slate-700">
          <p><strong>Referral bonus:</strong> a fixed amount for each friend who buys a paid membership with your code.</p>
          <p><strong>Cashback:</strong> a percentage of what you paid for eligible items after coupons and refunds. Delivery charges don’t count.</p>
          <p><strong>Limits:</strong> each campaign has a cap per member and a total budget. A reward is the smaller of the worked-out amount, what’s left of your cap, and what’s left of the budget.</p>
          <p><strong>Holds:</strong> rewards wait until a refund or return is no longer possible. If part of an order is returned, cashback goes down to match.</p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Pick a reward to see its calculation" />
        <CardBody>
          {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <p className="text-sm text-slate-600">No rewards yet.</p> : (
            <ul className="divide-y divide-slate-100">{q.data!.slice(0, 12).map((e) => <li key={e.id}><Link className="flex justify-between gap-3 py-2.5 text-sm hover:underline" href={`/rewards/reward-calculation?code=${e.code}`}><span className="truncate">{e.description}</span><span className="shrink-0 font-semibold">{formatINR(e.amountPaise)}</span></Link></li>)}</ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function Inner() {
  const code = useSearchParams().get('code');
  return code ? <One code={code} /> : <Explainer />;
}

export default function RewardCalculation() {
  return <RewardsShell title="Reward calculation" description="Every reward shows exactly how it was worked out."><RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={3} />}><Inner /></Suspense>}</RequireAuth></RewardsShell>;
}

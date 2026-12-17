'use client';
import { CheckCircle2, Circle, Clock } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, cn } from '@hnw/ui';
import { Users } from 'lucide-react';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { useReferrals, type ReferralRow } from '@/lib/rewards';
import { LinkButton } from '@/components/link-button';
import { RewardsShell } from '@/components/rewards-ui';

const STEPS = ['Signed up', 'Bought a membership', 'Reward ready'];
function stage(r: ReferralRow) {
  if (r.status === 'REJECTED') return -1;
  if (r.reward?.status === 'AVAILABLE') return 3;
  if (r.status === 'QUALIFIED') return 2;
  return 1;
}

function Inner() {
  const q = useReferrals();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data!;
  if (!rows.length) return <EmptyState icon={<Users className="h-8 w-8" />} title="Nothing to track yet" description="When someone signs up with your code, you’ll see each step here." action={<LinkButton href="/rewards/share-link" variant="accent">Invite friends</LinkButton>} />;
  const funnel = [rows.filter((r) => r.status !== 'REJECTED').length, rows.filter((r) => r.status === 'QUALIFIED').length, rows.filter((r) => r.reward?.status === 'AVAILABLE').length];
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <div key={s} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Step {i + 1}</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-navy">{funnel[i]}</p>
            <p className="text-sm text-slate-600">{s}</p>
          </div>
        ))}
      </div>
      <Card>
        <CardHeader title="Each friend" description="A referral counts when your friend pays for a membership. The reward is released after the hold for refunds." />
        <CardBody>
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => {
              const st = stage(r);
              return (
                <li key={r.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div><p className="font-medium text-navy">{r.name}</p><p className="text-xs text-slate-500">Signed up {fmtDate(r.joinedAt)}{r.qualifiedAt ? ` · qualified ${fmtDate(r.qualifiedAt)}` : ''}</p></div>
                  {st < 0 ? <p className="text-sm text-slate-600">Not eligible: {r.reason}</p> : (
                    <ol className="flex flex-wrap items-center gap-2 text-xs" aria-label={`${r.name}: step ${st} of 3`}>
                      {STEPS.map((label, i) => {
                        const done = i < st;
                        const Icon = done ? CheckCircle2 : i === st && r.status === 'HELD' ? Clock : Circle;
                        return <li key={label} className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1', done ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-white text-slate-500 ring-slate-200')}><Icon className="h-3.5 w-3.5" aria-hidden />{label}{i === 2 && !done && r.reward?.releaseAt ? ` · ${fmtDate(r.reward.releaseAt)}` : ''}</li>;
                      })}
                    </ol>
                  )}
                </li>
              );
            })}
          </ul>
        </CardBody>
      </Card>
    </div>
  );
}

export default function ConversionStatus() {
  return <RewardsShell title="From sign-up to reward" description="See where each person you invited is."><RequireAuth>{() => <Inner />}</RequireAuth></RewardsShell>;
}

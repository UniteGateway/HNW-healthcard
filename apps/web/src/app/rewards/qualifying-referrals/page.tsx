'use client';
import { BadgeCheck } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Table, Td } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { formatINR, fmtDate } from '@/lib/format';
import { useReferrals } from '@/lib/rewards';
import Link from 'next/link';
import { EntryBadge, RewardsShell } from '@/components/rewards-ui';

function Inner() {
  const q = useReferrals();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data!.filter((r) => r.status === 'QUALIFIED');
  if (!rows.length) return <EmptyState icon={<BadgeCheck className="h-8 w-8" />} title="No qualified referrals yet" description="A referral qualifies when the friend you invited buys a paid HNW membership." />;
  const total = rows.reduce((s, r) => s + (r.reward && r.reward.status !== 'REVERSED' ? r.reward.amountPaise : 0), 0);
  return (
    <Card>
      <CardHeader title={`${rows.length} qualified · ${formatINR(total)} earned`} description="Rewards are held until the membership can no longer be refunded." />
      <CardBody className="overflow-x-auto p-0">
        <Table head={['Friend', 'Qualified on', 'Reward', 'Ready on']}>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="font-medium text-navy">{r.name}</Td>
              <Td>{fmtDate(r.qualifiedAt)}</Td>
              <Td>{r.reward ? <Link href={`/rewards/reward-calculation?code=${r.reward.code}`} className="inline-flex items-center gap-2 hover:underline"><EntryBadge status={r.reward.status as 'PENDING'} />{formatINR(r.reward.amountPaise)}</Link> : <span className="text-xs text-slate-500">No campaign or budget left at the time</span>}</Td>
              <Td>{r.reward?.status === 'PENDING' ? fmtDate(r.reward.releaseAt) : r.reward?.status === 'AVAILABLE' ? 'Ready' : '—'}</Td>
            </tr>
          ))}
        </Table>
      </CardBody>
    </Card>
  );
}

export default function QualifyingReferrals() {
  return <RewardsShell title="Qualified referrals" description="Friends who bought a paid membership with your code."><RequireAuth>{() => <Inner />}</RequireAuth></RewardsShell>;
}

'use client';
import { Users } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Table, Td } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { formatINR, fmtDate } from '@/lib/format';
import { useReferrals } from '@/lib/rewards';
import { LinkButton } from '@/components/link-button';
import { EntryBadge, ReferralBadge, RewardsShell } from '@/components/rewards-ui';

function Inner() {
  const q = useReferrals();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data!;
  if (!rows.length) return <EmptyState icon={<Users className="h-8 w-8" />} title="No one has used your code yet" description="People who sign up with your code appear here." action={<LinkButton href="/rewards/share-link" variant="accent">Invite friends</LinkButton>} />;
  return (
    <Card>
      <CardHeader title={`${rows.length} ${rows.length === 1 ? 'person' : 'people'} you invited`} description="Names are shortened for privacy. You only ever see people you invited directly." />
      <CardBody className="overflow-x-auto p-0">
        <Table head={['Friend', 'Signed up', 'Status', 'Your reward']}>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="font-medium text-navy">{r.name}</Td>
              <Td>{fmtDate(r.joinedAt)}</Td>
              <Td><ReferralBadge status={r.status} />{r.reason && r.status !== 'JOINED' && <span className="mt-1 block text-xs text-slate-500">{r.reason}</span>}</Td>
              <Td>{r.reward ? <span className="flex items-center gap-2"><EntryBadge status={r.reward.status as 'PENDING'} />{formatINR(r.reward.amountPaise)}</span> : <span className="text-slate-400">—</span>}</Td>
            </tr>
          ))}
        </Table>
      </CardBody>
    </Card>
  );
}

export default function ReferralNetwork() {
  return <RewardsShell title="People you invited" description="Single level only: rewards never come from people your friends invite."><RequireAuth>{() => <Inner />}</RequireAuth></RewardsShell>;
}

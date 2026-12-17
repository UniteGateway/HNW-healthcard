'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { Card, CardBody, EmptyState, ErrorState, LoadingBlock, Table, Tabs, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { formatINR, fmtDate } from '@/lib/format';
import type { EntryView } from '@/lib/rewards';
import { EntryBadge, RewardsShell } from '@/components/rewards-ui';

function Inner() {
  const [tab, setTab] = useState('ALL');
  const q = useQuery({ queryKey: ['rewards', 'entries', tab], queryFn: () => api<EntryView[]>(`/rewards/entries?status=${tab}`) });
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[{ value: 'ALL', label: 'All' }, { value: 'PENDING', label: 'On hold' }, { value: 'AVAILABLE', label: 'Ready' }, { value: 'REVERSED', label: 'Cancelled' }]} />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<History className="h-8 w-8" />} title="Nothing here" description="Rewards you earn appear here, with how each was worked out." /> : (
        <Card><CardBody className="overflow-x-auto p-0">
          <Table head={['Date', 'Reward', 'Type', 'Status', 'Amount']}>
            {q.data!.map((e) => (
              <tr key={e.id}>
                <Td className="whitespace-nowrap">{fmtDate(e.createdAt)}</Td>
                <Td><Link href={`/rewards/reward-calculation?code=${e.code}`} className="text-navy hover:underline">{e.description}</Link><span className="block text-xs text-slate-500">{e.code}{e.status === 'PENDING' && e.releaseAt ? ` · ready ${fmtDate(e.releaseAt)}` : ''}{e.reverseReason ? ` · ${e.reverseReason}` : ''}</span></Td>
                <Td>{e.kindLabel}</Td>
                <Td><EntryBadge status={e.status} /></Td>
                <Td className={`text-right font-semibold tabular-nums ${e.status === 'REVERSED' ? 'text-slate-400 line-through' : ''}`}>{formatINR(e.amountPaise)}</Td>
              </tr>
            ))}
          </Table>
        </CardBody></Card>
      )}
      <p className="text-xs text-slate-500">Withdrawals are listed under <Link className="font-semibold text-orange-600 hover:underline" href="/rewards/payout-details">Withdrawals</Link>.</p>
    </div>
  );
}

export default function TransactionHistory() {
  return <RewardsShell title="Reward history" description="Every reward, hold, release and cancellation."><RequireAuth>{() => <Inner />}</RequireAuth></RewardsShell>;
}

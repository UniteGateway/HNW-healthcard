'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Landmark } from 'lucide-react';
import { Badge, Card, CardBody, EmptyState, ErrorState, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { formatINR, fmtDate, fmtDateTime } from '@/lib/format';
import { usePayouts } from '@/lib/rewards';
import { LinkButton } from '@/components/link-button';
import { PAYOUT_LABEL, PAYOUT_TONE, RewardsShell } from '@/components/rewards-ui';

function Inner() {
  const requested = useSearchParams().get('requested');
  const q = usePayouts();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data!.payouts;
  return (
    <div className="space-y-4">
      {requested && <Notice tone="success" title="Withdrawal requested">We’ll let you know when it’s sent.</Notice>}
      {!rows.length ? <EmptyState icon={<Landmark className="h-8 w-8" />} title="No withdrawals yet" action={<LinkButton href="/rewards/withdrawal" variant="accent">Withdraw</LinkButton>} /> : (
        <Card><CardBody className="overflow-x-auto p-0">
          <Table head={['Requested', 'Reference', 'To', 'Status', 'Amount']}>
            {rows.map((p) => (
              <tr key={p.id}>
                <Td className="whitespace-nowrap">{fmtDate(p.createdAt)}</Td>
                <Td><span className="font-mono text-xs">{p.code}</span>{p.gatewayRef && <span className="block text-xs text-slate-500">Payment ref {p.gatewayRef.slice(0, 22)}</span>}</Td>
                <Td>{p.maskedTo}</Td>
                <Td><Badge tone={PAYOUT_TONE[p.status]}>{PAYOUT_LABEL[p.status]}</Badge>{p.decidedAt && <span className="block text-xs text-slate-500">{fmtDateTime(p.decidedAt)}</span>}{p.decisionNote && <span className="block text-xs text-slate-600">{p.decisionNote}</span>}</Td>
                <Td className="text-right font-semibold tabular-nums">{formatINR(p.amountPaise)}</Td>
              </tr>
            ))}
          </Table>
        </CardBody></Card>
      )}
      <p className="text-xs text-slate-500">Test mode: “Sent” means the test payout service accepted it. No real money moves until HNW connects its payment provider.</p>
    </div>
  );
}

export default function PayoutDetails() {
  return <RewardsShell title="Withdrawals" description="Each withdrawal, where it went and its payment reference."><RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={3} />}><Inner /></Suspense>}</RequireAuth></RewardsShell>;
}

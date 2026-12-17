'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Receipt } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, Table, Td, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import type { MembershipOrder } from '@/lib/membership';
import { fmtDateTime, formatINR, humanize } from '@/lib/format';
import { StatusBadge } from '@/components/status';

function Orders() {
  const q = useQuery({ queryKey: ['membership', 'orders'], queryFn: () => api<MembershipOrder[]>('/membership/orders') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState icon={<Receipt className="h-8 w-8" />} title="No membership payments yet" description="Purchases, renewals and upgrades appear here with GST breakdowns." action={<Link href="/membership/card-comparison" className={buttonClass()}>Choose a plan</Link>} />;
  return (
    <Table head={['Order', 'Date', 'Type', 'Plan', 'Amount', 'Status', '']}>
      {q.data!.map((o) => (
        <tr key={o.id}>
          <Td className="font-mono text-xs">{o.code}</Td>
          <Td className="whitespace-nowrap text-xs">{fmtDateTime(o.paidAt ?? o.createdAt)}</Td>
          <Td>{humanize(o.kind)}</Td>
          <Td className="font-medium text-navy">{o.plan.name}</Td>
          <Td>{formatINR(o.totalPaise)}<span className="block text-xs text-slate-500">incl. GST {formatINR(o.gstPaise)}</span></Td>
          <Td><StatusBadge status={o.status === 'CREATED' ? 'PENDING' : o.status} /></Td>
          <Td><Link href={`/auth/payment-confirmation?order=${o.id}`} className="text-sm font-medium text-orange-600 hover:underline">Receipt</Link></Td>
        </tr>
      ))}
    </Table>
  );
}

export default function TransactionsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Membership</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Transactions</h1>
      <RequireAuth>{() => <Orders />}</RequireAuth>
    </div>
  );
}

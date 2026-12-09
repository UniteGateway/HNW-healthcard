'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Table, Td, buttonClass } from '@hnw/ui';
import { BENEFIT_CATEGORY_LABELS, type BenefitCategory } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { useMyMembership } from '@/lib/membership';
import { fmtDateTime } from '@/lib/format';
import { BenefitBalances } from '@/components/membership-ui';

interface Usage { id: string; usedAt: string; quantity: number; note: string | null; provider: string; benefit: { title: string; category: string } }

function Ledger() {
  const m = useMyMembership();
  const u = useQuery({ queryKey: ['membership', 'usage'], queryFn: () => api<Usage[]>('/membership/usage') });
  if (m.isLoading || u.isLoading) return <LoadingBlock rows={5} />;
  if (m.error || u.error) return <ErrorState error={m.error ?? u.error} />;
  if (!m.data) return <EmptyState title="No membership yet" action={<Link href="/membership/card-comparison" className={buttonClass()}>Choose a plan</Link>} />;
  return (
    <div className="space-y-6">
      <Card><CardHeader title="Balances" description="What you have left in the current period." /><CardBody><BenefitBalances benefits={m.data.benefits} /></CardBody></Card>
      <Card>
        <CardHeader title="Usage history" description="Every benefit recorded by a partner, newest first." />
        <CardBody>
          {!u.data!.length ? <EmptyState icon={<History className="h-8 w-8" />} title="No benefits used yet" description="When a partner scans your card and records a benefit, it appears here." /> : (
            <Table head={['Date', 'Benefit', 'Partner', 'Note']}>
              {u.data!.map((r) => (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap text-xs">{fmtDateTime(r.usedAt)}</Td>
                  <Td><span className="font-medium text-navy">{r.benefit.title}</span><span className="block text-xs text-slate-500">{BENEFIT_CATEGORY_LABELS[r.benefit.category as BenefitCategory]}</span></Td>
                  <Td>{r.provider}</Td>
                  <Td className="text-xs text-slate-600">{r.note ?? '—'}</Td>
                </tr>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function BenefitLedgerPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Membership</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Benefit ledger</h1>
      <RequireAuth>{() => <Ledger />}</RequireAuth>
    </div>
  );
}

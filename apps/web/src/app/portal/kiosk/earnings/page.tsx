'use client';
import { useQuery } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Stat, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { StackedMonthlyChart } from '@/components/charts';
import { KioskHeader, useKiosk } from '@/components/kiosk-ui';

interface Earnings {
  fees: { sessionFeePaise: number; saleCommissionBps: number; tdsBps: number };
  totals: { balancePaise: number; paidGrossPaise: number; paidNetPaise: number; tdsPaise: number };
  months: Array<{ month: string; visits: number; visitFeesPaise: number; sales: number; commissionPaise: number }>;
  payouts: Array<{ id: string; code: string; grossPaise: number; tdsPaise: number; netPaise: number; reference: string; createdAt: string }>;
  note: string;
}
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

export default function EarningsPage() {
  const { org, canAdmin } = useKiosk();
  const q = useQuery({ queryKey: ['kiosk', org.id, 'earnings'], queryFn: () => api<Earnings>(`/orgs/${org.id}/kiosk/earnings`), enabled: canAdmin });
  const body = () => {
    if (!canAdmin) return <EmptyState icon={<Wallet className="h-8 w-8" />} title="For owners and admins" description="Ask your operator’s owner or admin to see earnings and payouts." />;
    if (q.isLoading) return <LoadingBlock rows={6} />;
    if (q.error) return <ErrorState error={q.error} />;
    const e = q.data!;
    const year = e.months.reduce((t, m) => t + m.visitFeesPaise + m.commissionPaise, 0);
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Owed to you now" value={formatINR(e.totals.balancePaise)} hint="Paid out after TDS" />
          <Stat label="Last 12 months" value={formatINR(year)} hint={`${e.months.reduce((t, m) => t + m.visits, 0)} visits · ${e.months.reduce((t, m) => t + m.sales, 0)} sales`} />
          <Stat label="Paid out so far" value={formatINR(e.totals.paidNetPaise)} hint={`After ${formatINR(e.totals.tdsPaise)} TDS`} />
          <Stat label="Your rates" value={`${formatINR(e.fees.sessionFeePaise)} / visit`} hint={`${e.fees.saleCommissionBps / 100}% on memberships sold`} />
        </div>
        <Card>
          <CardHeader title="Earnings by month" description="Visit fees and membership commission." />
          <CardBody><StackedMonthlyChart label="Kiosk earnings by month" data={e.months.map((m) => ({ month: monthLabel(m.month), visitFeesPaise: m.visitFeesPaise, commissionPaise: m.commissionPaise }))} series={[{ key: 'visitFeesPaise', label: 'Visit fees' }, { key: 'commissionPaise', label: 'Membership commission' }]} format={formatINR} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Payouts" description={`TDS at ${e.fees.tdsBps / 100}% is deducted under section 194H and shows in your Form 26AS.`} />
          {e.payouts.length ? (
            <Table head={['Payout', 'Date', 'Earned', 'TDS', 'Paid to you', 'Bank reference']}>
              {e.payouts.map((p) => (
                <tr key={p.id}><Td className="font-mono text-xs">{p.code}</Td><Td>{fmtDate(p.createdAt)}</Td><Td className="tabular-nums">{formatINR(p.grossPaise)}</Td><Td className="tabular-nums">{formatINR(p.tdsPaise)}</Td><Td className="font-semibold tabular-nums">{formatINR(p.netPaise)}</Td><Td className="font-mono text-xs">{p.reference}</Td></tr>
              ))}
            </Table>
          ) : <CardBody><p className="text-sm text-slate-500">No payouts yet.</p></CardBody>}
        </Card>
        <p className="text-xs text-slate-500">{e.note}</p>
      </div>
    );
  };
  return (
    <div>
      <KioskHeader title="Earnings" description="What HNW owes you for screening visits and membership sales." />
      {body()}
    </div>
  );
}

'use client';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Gift, IndianRupee, Wallet } from 'lucide-react';
import { Card, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';

interface Row { consults: number; paid: number; covered: number; grossPaise: number; platformFeePaise: number; gstPaise: number; netPaise: number }
interface E { feePaise: number; payee: string; total: Row; months: Array<Row & { month: string }> }
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function DoctorEarnings() {
  const q = useQuery({ queryKey: ['tele', 'earnings'], queryFn: () => api<E>('/tele/doctor/earnings') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const e = q.data!;
  const max = Math.max(1, ...e.months.map((m) => m.netPaise));
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Doctor console" title="Earnings" description={`Paid to ${e.payee}. Your fee is ${formatINR(e.feePaise)} per consultation.`} />
      <Notice tone="info" title="How earnings are calculated">A fixed fee per completed consultation, less HNW’s 10% platform fee and GST on that fee. Earnings never depend on prescribing medicines, ordering tests or referring patients. Membership-covered consultations are settled under the partner agreement.</Notice>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Net earnings" value={formatINR(e.total.netPaise)} icon={<Wallet className="h-5 w-5" />} accent="green" hint="All time" />
        <Stat label="Gross fees" value={formatINR(e.total.grossPaise)} icon={<IndianRupee className="h-5 w-5" />} accent="navy" hint={`Platform fee ${formatINR(e.total.platformFeePaise)} + GST ${formatINR(e.total.gstPaise)}`} />
        <Stat label="Completed consultations" value={e.total.consults} icon={<CheckCircle2 className="h-5 w-5" />} accent="orange" hint={`${e.total.paid} paid`} />
        <Stat label="Membership-covered" value={e.total.covered} icon={<Gift className="h-5 w-5" />} accent="gold" hint="Settled per agreement" />
      </div>
      <Card className="overflow-hidden">
        <CardHeader title="By month" />
        <Table head={['Month', 'Consultations', 'Gross', 'Platform fee + GST', 'Net', '']}>
          {e.months.map((m) => (
            <tr key={m.month}>
              <Td className="font-medium text-navy">{monthLabel(m.month)}</Td>
              <Td>{m.consults}{m.covered ? <span className="text-xs text-slate-500"> ({m.covered} covered)</span> : null}</Td>
              <Td>{formatINR(m.grossPaise)}</Td>
              <Td>{formatINR(m.platformFeePaise + m.gstPaise)}</Td>
              <Td className="font-semibold text-navy">{formatINR(m.netPaise)}</Td>
              <Td className="w-40"><div className="h-2 rounded-full bg-navy-50"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${(m.netPaise / max) * 100}%` }} /></div></Td>
            </tr>
          ))}
        </Table>
      </Card>
      <p className="text-xs text-slate-500">Payouts are made to the practice or hospital through the payment provider (test mode in this demo).</p>
    </div>
  );
}

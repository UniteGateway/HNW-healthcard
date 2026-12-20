'use client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { KIND_LABELS, STATUS_LABELS, type ResourceKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { CountChart, RevenueChart, SpendChart, StackedMonthlyChart, UtilizationChart } from '@/components/charts';
import { useOrg } from '../org-context';

interface A {
  utilization: Array<{ resourceId: string; title: string; kind: ResourceKind; openUnitHours: number; bookedUnitHours: number; utilizationPct: number }>;
  revenueByMonth: Array<{ month: string; revenuePaise: number }>;
  bookingsByStatus: Record<string, number>;
  channelMix: Array<{ channel: string; bookings: number; valuePaise: number }>;
  settlements: { grossPaise: number; commissionPaise: number; netPaise: number };
  care: null | { byMonth: Array<{ month: string; opdCompleted: number; opdNoShow: number; admissions: number; discharges: number; collectedPaise: number }>; averageStayDays: number | null; noShowPct: number | null; insurerSharePct: number | null };
}

export default function Analytics() {
  const { org } = useOrg();
  const q = useQuery({ queryKey: ['analytics', org.id], queryFn: () => api<A>(`/orgs/${org.id}/analytics`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Analytics" title="Utilisation & revenue" description="Utilisation = booked unit-hours ÷ open unit-hours over the last 90 days and next 30 days. Computed from bookings, appointments and stays — counts only, no patient data." />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Settled gross" value={formatINR(a.settlements.grossPaise)} />
        <Stat label="Marketplace fees" value={formatINR(a.settlements.commissionPaise)} />
        <Stat label="Net settled to you" value={formatINR(a.settlements.netPaise)} />
        {a.channelMix.map((c) => <Stat key={c.channel} label={`${c.channel} bookings`} value={c.bookings} hint={formatINR(c.valuePaise)} />)}
      </div>
      {a.care && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Average length of stay" value={a.care.averageStayDays != null ? `${a.care.averageStayDays} days` : '—'} hint="Discharged stays, last 6 months" />
            <Stat label="OPD no-show rate" value={a.care.noShowPct != null ? `${a.care.noShowPct}%` : '—'} />
            <Stat label="Paid by insurers" value={a.care.insurerSharePct != null ? `${a.care.insurerSharePct}%` : '—'} hint="Share of stay payments you recorded" />
          </div>
          <div className="grid gap-6 xl:grid-cols-2">
            <Card><CardHeader title="OPD visits" description="Completed and missed appointments by month" /><CardBody><StackedMonthlyChart data={a.care.byMonth} series={[{ key: 'opdCompleted', label: 'Seen' }, { key: 'opdNoShow', label: 'No-show' }]} format={(v) => String(v)} label="OPD visits by month" /></CardBody></Card>
            <Card><CardHeader title="Admissions" description="Patients admitted through HNW by month" /><CardBody><CountChart data={a.care.byMonth} dataKey="admissions" label="Admissions by month" /></CardBody></Card>
          </div>
          <Card><CardHeader title="Stay payments recorded" description="Payments you recorded against HNW stays, from patients and insurers. HNW doesn’t collect hospital bills." /><CardBody><SpendChart data={a.care.byMonth.map((m) => ({ month: m.month, paise: m.collectedPaise }))} /></CardBody></Card>
        </>
      )}
      <Card><CardHeader title="Revenue by month" description="Completed and settled engagements, by end date" /><CardBody><RevenueChart data={a.revenueByMonth} /></CardBody></Card>
      <Card><CardHeader title="Utilisation by listing" /><CardBody><UtilizationChart data={a.utilization} /></CardBody></Card>
      <Card>
        <CardHeader title="Table view" />
        <CardBody>
          <Table head={['Listing', 'Type', 'Open unit-hours', 'Booked unit-hours', 'Utilisation']}>
            {a.utilization.map((u) => <tr key={u.resourceId}><Td>{u.title}</Td><Td className="text-xs">{KIND_LABELS[u.kind]}</Td><Td>{u.openUnitHours}</Td><Td>{u.bookedUnitHours}</Td><Td>{u.utilizationPct}%</Td></tr>)}
          </Table>
          <p className="mt-3 text-xs text-slate-500">Bookings by status: {Object.entries(a.bookingsByStatus).map(([s, n]) => `${STATUS_LABELS[s as keyof typeof STATUS_LABELS] ?? s} ${n}`).join(' · ') || 'none'}</p>
        </CardBody>
      </Card>
    </div>
  );
}

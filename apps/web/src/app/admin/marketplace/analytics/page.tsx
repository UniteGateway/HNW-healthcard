'use client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { VERTICAL_LABELS, type Vertical } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR, humanize } from '@/lib/format';
import { RevenueChart } from '@/components/charts';

interface P { revenueByMonth: Array<{ month: string; revenuePaise: number }>; byVertical: Array<{ vertical: Vertical; bookings: number; valuePaise: number; b2b: number; b2c: number; utilizationPct: number }>; topProviders: Array<{ id: string; displayName: string; type: string; ratingAvg: number; revenuePaise: number; bookings: number }>; commissionPaise: number; settledGrossPaise: number }

export default function PlatformAnalytics() {
  const q = useQuery({ queryKey: ['admin', 'analytics'], queryFn: () => api<P>('/admin/analytics') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Analytics" title="Utilisation & revenue — platform" description="Aggregated from bookings and settlements. No clinical or patient data is used." />
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat label="Settled gross" value={formatINR(a.settledGrossPaise)} />
        <Stat label="Marketplace fee revenue" value={formatINR(a.commissionPaise)} />
      </div>
      <Card><CardHeader title="Completed booking value by month" /><CardBody><RevenueChart data={a.revenueByMonth} /></CardBody></Card>
      <Card>
        <CardHeader title="By vertical" />
        <CardBody>
          <Table head={['Vertical', 'Bookings', 'B2B / B2C', 'Value', 'Utilisation (90d back, 30d ahead)']}>
            {a.byVertical.map((v) => <tr key={v.vertical}><Td className="font-medium text-navy">{VERTICAL_LABELS[v.vertical]}</Td><Td>{v.bookings}</Td><Td>{v.b2b} / {v.b2c}</Td><Td>{formatINR(v.valuePaise)}</Td><Td><div className="flex items-center gap-2"><div className="h-2 w-28 rounded-full bg-navy-50"><div className="h-2 rounded-full bg-navy" style={{ width: `${v.utilizationPct}%` }} /></div>{v.utilizationPct}%</div></Td></tr>)}
          </Table>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Top providers by completed value" />
        <CardBody>
          <Table head={['Provider', 'Type', 'Bookings', 'Value', 'Rating']}>
            {a.topProviders.map((p) => <tr key={p.id}><Td>{p.displayName}</Td><Td className="text-xs">{humanize(p.type)}</Td><Td>{p.bookings}</Td><Td>{formatINR(p.revenuePaise)}</Td><Td>{p.ratingAvg ? p.ratingAvg.toFixed(1) : '—'}</Td></tr>)}
          </Table>
        </CardBody>
      </Card>
    </div>
  );
}

'use client';
import { useQuery } from '@tanstack/react-query';
import { Building2, Clock, Home, ScanLine } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, PageHeader, Stat } from '@hnw/ui';
import { api } from '@/lib/api';
import { RevenueChart } from '@/components/charts';
import { useOrg } from '../../org-context';
import { LabTabs } from '../lab-tabs';

interface Analytics { months: Array<{ month: string; bookings: number; revenuePaise: number }>; topTests: Array<{ name: string; count: number }>; status: Record<'booked' | 'inLab' | 'ready' | 'cancelled' | 'missed', number>; kinds: { home: number; visit: number; imaging: number }; avgTurnaroundHours: number | null }

export default function LabAnalytics() {
  const { org } = useOrg();
  const q = useQuery({ queryKey: ['lab', org.id, 'analytics'], queryFn: () => api<Analytics>(`/orgs/${org.id}/lab/analytics`) });
  return (
    <div>
      <PageHeader eyebrow="Laboratory" title="Analytics" description="The last 6 months of bookings through HNW." />
      <LabTabs orgId={org.id} />
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (() => {
        const a = q.data!;
        const max = Math.max(1, ...a.topTests.map((t) => t.count));
        const total = Object.values(a.status).reduce((x, y) => x + y, 0) || 1;
        return (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat icon={<Clock />} label="Average report time" value={a.avgTurnaroundHours != null ? `${a.avgTurnaroundHours} h` : '—'} hint="From collection to release" />
              <Stat icon={<Home />} accent="orange" label="Home collections" value={a.kinds.home} />
              <Stat icon={<Building2 />} accent="gold" label="Lab visits" value={a.kinds.visit} />
              <Stat icon={<ScanLine />} accent="green" label="Scans" value={a.kinds.imaging} />
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <Card><CardHeader title="Revenue by month" description="Reports released, paid bookings" /><CardBody><RevenueChart data={a.months} /></CardBody></Card>
              <Card>
                <CardHeader title="Most booked tests" />
                <CardBody className="space-y-2">
                  {a.topTests.map((t) => <div key={t.name} className="text-sm"><div className="flex justify-between"><span>{t.name}</span><span className="font-semibold text-navy">{t.count}</span></div><div className="mt-1 h-2 rounded-full bg-navy-50"><div className="h-2 rounded-full bg-orange" style={{ width: `${(t.count / max) * 100}%` }} /></div></div>)}
                </CardBody>
              </Card>
            </div>
            <Card>
              <CardHeader title="Where bookings ended up" />
              <CardBody className="grid gap-3 sm:grid-cols-5">
                {([['ready', 'Report released'], ['inLab', 'In the lab'], ['booked', 'Upcoming'], ['cancelled', 'Cancelled'], ['missed', 'Missed']] as const).map(([k, l]) => <div key={k} className="rounded-xl bg-navy-50/60 p-3"><p className="text-2xl font-semibold text-navy">{a.status[k]}</p><p className="text-xs text-slate-600">{l} · {Math.round((a.status[k] / total) * 100)}%</p></div>)}
              </CardBody>
            </Card>
          </div>
        );
      })()}
    </div>
  );
}

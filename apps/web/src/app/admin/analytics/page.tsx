'use client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, PageHeader, Stat } from '@hnw/ui';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { CountChart, StackedMonthlyChart } from '@/components/charts';
import { pct } from '@/components/admin-ui';

interface An {
  months: Array<{ month: string; signups: number; membershipPaise: number; telePaise: number; labPaise: number; marketplacePaise: number; opd: number; tele: number; lab: number }>;
  funnel: Array<{ step: string; count: number }>;
  topCities: Array<{ city: string; members: number }>;
  rates: { opdCancelPct: number; opdNoShowPct: number; teleExpiredPct: number; labCancelPct: number };
}

const monthLabel = (k: string) => new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${k}-01T00:00:00Z`));

export default function PlatformAnalytics() {
  const q = useQuery({ queryKey: ['admin', 'platform-analytics'], queryFn: () => api<An>('/admin/platform-analytics') });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const a = q.data!;
  const rows = a.months.map((m) => ({ ...m, month: monthLabel(m.month) }));
  const top = Math.max(1, a.funnel[0]?.count ?? 1);
  const maxCity = Math.max(1, ...a.topCities.map((c) => c.members));
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration" title="Platform analytics" description="Twelve months of sign-ups, money collected and care delivered. No clinical data is used here." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="OPD cancellations" value={pct(a.rates.opdCancelPct)} accent="navy" />
        <Stat label="OPD no-shows" value={pct(a.rates.opdNoShowPct)} accent="orange" />
        <Stat label="Teleconsults expired or declined" value={pct(a.rates.teleExpiredPct)} accent="gold" />
        <Stat label="Lab cancellations" value={pct(a.rates.labCancelPct)} accent="green" />
      </div>
      <Card>
        <CardHeader title="Money collected by service" description="Successful payments per month, before refunds. OPD fees are paid at the hospital and are not included." />
        <CardBody>
          <StackedMonthlyChart label="Money collected by service per month" data={rows} format={formatINR} series={[
            { key: 'membershipPaise', label: 'Memberships' }, { key: 'telePaise', label: 'Teleconsultations' }, { key: 'labPaise', label: 'Lab tests' }, { key: 'marketplacePaise', label: 'Infrastructure marketplace' },
          ]} />
        </CardBody>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Care volume" description="Appointments, teleconsultations and lab bookings created per month." />
          <CardBody>
            <StackedMonthlyChart label="Care volume per month" data={rows} format={(v) => String(v)} series={[{ key: 'opd', label: 'OPD' }, { key: 'tele', label: 'Teleconsultations' }, { key: 'lab', label: 'Lab bookings' }]} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="New members" description="Member accounts created per month." />
          <CardBody><CountChart data={rows} dataKey="signups" label="New members" /></CardBody>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Member journey" description="How many current members reached each step." />
          <CardBody className="space-y-3">
            {a.funnel.map((f) => (
              <div key={f.step}>
                <div className="flex justify-between text-sm"><span className="text-slate-600">{f.step}</span><span className="tabular-nums font-semibold text-navy">{f.count} <span className="font-normal text-slate-500">· {pct((f.count / top) * 100)}</span></span></div>
                <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-navy" style={{ width: `${(f.count / top) * 100}%` }} /></div>
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Top cities" description="Active memberships by card city." />
          <CardBody className="space-y-3">
            {a.topCities.length === 0 && <p className="text-sm text-slate-500">No active memberships yet.</p>}
            {a.topCities.map((c) => (
              <div key={c.city}>
                <div className="flex justify-between text-sm"><span className="text-slate-600">{c.city}</span><span className="tabular-nums font-semibold text-navy">{c.members}</span></div>
                <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-orange" style={{ width: `${(c.members / maxCity) * 100}%` }} /></div>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

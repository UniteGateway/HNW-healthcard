'use client';
import { useQuery } from '@tanstack/react-query';
import { Clock3, Star, UserCheck, Users } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Stat } from '@hnw/ui';
import { api } from '@/lib/api';
import { StackedMonthlyChart } from '@/components/charts';

interface An {
  months: Array<{ month: string; opdSeen: number; opdNoShow: number; teleCompleted: number; teleMissed: number }>;
  totals: { opdSeen: number; teleCompleted: number; patients: number; noShowRate: number | null; teleAnswerRate: number | null; avgCallMinutes: number | null; rating: { avg: number; count: number } | null; recentRating: number | null };
}
const monthLabel = (k: string) => new Date(`${k}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

export default function DoctorAnalytics() {
  const q = useQuery({ queryKey: ['doctor', 'analytics'], queryFn: () => api<An>('/doctor/analytics') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const a = q.data!;
  const t = a.totals;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Doctor console" title="Analytics" description="Your workload and patient experience over the last six months." />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Patients seen" value={t.patients} hint={`${t.opdSeen} OPD · ${t.teleCompleted} online`} icon={<Users className="h-4 w-4" />} />
        <Stat label="OPD no-show rate" value={pct(t.noShowRate)} icon={<UserCheck className="h-4 w-4" />} />
        <Stat label="Online requests answered" value={pct(t.teleAnswerRate)} hint={t.avgCallMinutes !== null ? `Average call ${t.avgCallMinutes} min` : undefined} icon={<Clock3 className="h-4 w-4" />} />
        <Stat label="Patient rating" value={t.rating ? `${t.rating.avg.toFixed(1)} / 5` : '—'} hint={t.rating ? `${t.rating.count} ratings` : 'No ratings yet'} icon={<Star className="h-4 w-4" />} accent="orange" />
      </div>
      <Card>
        <CardHeader title="Consultations by month" />
        <CardBody>
          <StackedMonthlyChart label="OPD visits and online consultations by month" data={a.months.map((m) => ({ month: monthLabel(m.month), opd: m.opdSeen, tele: m.teleCompleted }))} series={[{ key: 'opd', label: 'OPD visits' }, { key: 'tele', label: 'Online consultations' }]} format={(v) => String(v)} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Missed appointments by month" />
        <CardBody>
          <StackedMonthlyChart label="OPD no-shows and unanswered online requests by month" data={a.months.map((m) => ({ month: monthLabel(m.month), noshow: m.opdNoShow, missed: m.teleMissed }))} series={[{ key: 'noshow', label: 'OPD no-shows' }, { key: 'missed', label: 'Online requests not answered' }]} format={(v) => String(v)} />
        </CardBody>
      </Card>
      <Notice tone="info">These figures deliberately leave out prescriptions, referrals and test orders. Your pay on HNW never depends on what you prescribe or order.</Notice>
    </div>
  );
}

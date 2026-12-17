'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck2, Gift, QrCode } from 'lucide-react';
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, Tabs, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { dayLabel, timeLabel, type Appointment } from '@/lib/opd';
import { AppointmentBadge } from '@/components/opd-ui';

const OPEN = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'];

function List() {
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const q = useQuery({ queryKey: ['my-appointments'], queryFn: () => api<Appointment[]>('/opd/appointments') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const upcoming = q.data!.filter((a) => OPEN.includes(a.status)).sort((a, b) => a.slot.startsAt.localeCompare(b.slot.startsAt));
  const past = q.data!.filter((a) => !OPEN.includes(a.status));
  const rows = tab === 'upcoming' ? upcoming : past;
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[{ value: 'upcoming', label: 'Upcoming', count: upcoming.length }, { value: 'past', label: 'Past & cancelled', count: past.length }]} />
      {rows.length === 0 ? (
        <EmptyState icon={<CalendarCheck2 className="h-8 w-8" />} title={tab === 'upcoming' ? 'No upcoming appointments' : 'No past appointments'} description="Find a hospital and book an OPD visit." action={<Link href="/hospitals" className={buttonClass({ variant: 'accent' })}>Find a hospital</Link>} />
      ) : (
        rows.map((a) => (
          <Card key={a.id} className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
            <div className="grid w-20 shrink-0 place-items-center rounded-2xl bg-navy-50 py-2 text-center text-navy">
              <span className="text-[11px] font-semibold uppercase">{dayLabel(a.slot.startsAt)}</span>
              <span className="text-lg font-bold">{timeLabel(a.slot.startsAt)}</span>
            </div>
            <Link href={`/hospitals/appointments/${a.id}`} className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-navy hover:underline">{a.slot.session.professional.fullName} <AppointmentBadge status={a.status} />{a.usesBenefit && <Badge tone="gold"><Gift className="mr-1 inline h-3 w-3" />Benefit</Badge>}</p>
              <p className="truncate text-sm text-slate-500">{a.department.name} · {a.org.displayName} · {a.code}</p>
              {a.patient && <p className="truncate text-xs text-slate-500">For {a.patient.name}</p>}
            </Link>
            {a.status === 'BOOKED' && <Link href={`/hospitals/appointments/${a.id}/qr`} className={buttonClass({ variant: 'secondary', size: 'sm' })}><QrCode className="h-4 w-4" /> Check-in QR</Link>}
            {a.hasSummary && <Link href={`/hospitals/appointments/${a.id}/summary`} className={buttonClass({ variant: 'secondary', size: 'sm' })}>Summary</Link>}
          </Card>
        ))
      )}
    </div>
  );
}

export default function UpcomingAppointments() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Hospitals & OPD</p><h1 className="text-3xl font-bold tracking-tight text-navy">My appointments</h1></div>
        <Link href="/hospitals" className={buttonClass({ variant: 'accent' })}>Book a visit</Link>
      </div>
      <RequireAuth>{() => <List />}</RequireAuth>
    </div>
  );
}

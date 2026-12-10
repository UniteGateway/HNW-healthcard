'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Repeat } from 'lucide-react';
import { Card, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { ConsultBadge, patientLine } from '@/components/tele-ui';
import type { ConsultStatus } from '@/lib/tele';

interface F { id: string; code: string; patient: { name: string; age: number; sex: string }; completedAt: string; followUpBy: string; overdue: boolean; booked: { id: string; status: ConsultStatus; scheduledFor: string | null } | null }

export default function DoctorFollowUps() {
  const q = useQuery({ queryKey: ['tele', 'follow-ups'], queryFn: () => api<F[]>('/tele/doctor/follow-ups') });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Doctor console" title="Follow-ups" description="Patients you asked to follow up. Their follow-up with you is free; overdue ones are highlighted." />
      <Card>
        <CardHeader title="Due and upcoming" />
        {q.isLoading ? <div className="p-5"><LoadingBlock rows={4} /></div> : q.error ? <div className="p-5"><ErrorState error={q.error} /></div> : q.data!.length === 0 ? <div className="p-5"><EmptyState icon={<Repeat className="h-8 w-8" />} title="No follow-ups due" /></div> : (
          <ul className="divide-y divide-navy-50">
            {q.data!.map((f) => (
              <li key={f.id} className={`flex flex-wrap items-center gap-4 px-5 py-4 ${f.overdue ? 'bg-amber-50/60' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy">{patientLine(f.patient)}</p>
                  <p className="text-sm text-slate-500"><Link className="font-mono hover:underline" href={`/portal/doctor/consultations/${f.id}`}>{f.code}</Link> · seen {fmtDateTime(f.completedAt)}</p>
                </div>
                <p className={`text-sm ${f.overdue ? 'font-semibold text-amber-800' : 'text-navy'}`}><CalendarClock className="mr-1 inline h-4 w-4" aria-hidden />{f.overdue ? 'Overdue since' : 'By'} {fmtDateTime(f.followUpBy)}</p>
                {f.booked ? <Link href={`/portal/doctor/consultations/${f.booked.id}`}><ConsultBadge status={f.booked.status} /></Link> : <span className="text-sm text-slate-500">Not booked yet</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

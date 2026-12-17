'use client';
import Link from 'next/link';
import { CalendarClock, Repeat } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, buttonClass } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { useMyConsults } from '@/lib/tele';
import { Avatar, ConsultBadge } from '@/components/tele-ui';

function Inner() {
  const q = useMyConsults();
  const due = (q.data ?? []).filter((c) => c.followUp);
  const booked = (q.data ?? []).filter((c) => c.kind === 'FOLLOW_UP');
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Telemedicine" title="Follow-ups" description="When your doctor asks to see you again, the follow-up with the same doctor is free until a few days after the date they set." />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : due.length === 0 && booked.length === 0 ? (
        <EmptyState icon={<Repeat className="h-8 w-8" />} title="No follow-ups" description="Follow-ups your doctors request will appear here." />
      ) : (
        <div className="space-y-3">
          {due.map((c) => (
            <Card key={c.id} className="flex flex-wrap items-center gap-4 p-4">
              <Avatar name={c.doctor.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy">{c.doctor.name}</p>
                <p className="text-sm text-slate-500">After {c.code}{c.notes ? ` · ${c.notes.provisionalDiagnosis}` : ''}</p>
                <p className="text-sm text-navy"><CalendarClock className="mr-1 inline h-4 w-4 text-orange" aria-hidden />Follow up by {fmtDateTime(c.followUp!.by)}</p>
              </div>
              {c.followUp!.booked ? <span className="text-sm font-semibold text-emerald-700">Booked</span> : c.followUp!.open ? <Link href={`/telemedicine/doctors/${c.doctor.id}?followUpOf=${c.id}`} className={buttonClass({ variant: 'accent', size: 'sm' })}>Book free follow-up</Link> : <span className="text-sm text-slate-500">Window closed</span>}
            </Card>
          ))}
          {booked.length > 0 && <h2 className="pt-4 text-lg font-semibold text-navy">Booked follow-ups</h2>}
          {booked.map((c) => (
            <Card key={c.id} className="transition hover:shadow-lift">
              <Link href={`/telemedicine/consultations/${c.id}`} className="flex flex-wrap items-center gap-4 p-4"><Avatar name={c.doctor.name} size="sm" /><div className="flex-1"><p className="font-semibold text-navy">{c.doctor.name}</p><p className="text-sm text-slate-500">{c.code} · {fmtDateTime(c.scheduledFor ?? c.queuedAt)}</p></div><ConsultBadge status={c.status} /></Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function FollowUps() {
  return <RequireAuth>{() => <Inner />}</RequireAuth>;
}

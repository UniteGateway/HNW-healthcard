'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { dayLabel, timeLabel, useAppointment, type Slot } from '@/lib/opd';
import { SlotPicker } from '@/components/opd-ui';

function Reschedule({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const a = useAppointment(id);
  const [pick, setPick] = useState<Slot | null>(null);
  const slots = useQuery({
    queryKey: ['opd-slots', a.data?.org.id, a.data?.department.specialty, 14],
    enabled: !!a.data,
    queryFn: () => api<Slot[]>(`/hospitals/${a.data!.org.id}/slots${qs({ specialty: a.data!.department.specialty, days: 14 })}`),
  });
  const go = useMutation({ mutationFn: () => api(`/opd/appointments/${id}/reschedule`, { body: { slotId: pick!.id } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['appointment', id] }); router.push(`/hospitals/appointments/${id}`); } });
  if (a.isLoading) return <LoadingBlock rows={6} />;
  if (a.error) return <ErrorState error={a.error} />;
  const appt = a.data!;
  if (!appt.canChange) return <Notice tone="warning">This appointment can no longer be rescheduled online (it is within 2 hours, already rescheduled twice, or no longer booked). <Link className="underline" href={`/hospitals/appointments/${id}`}>Back to the appointment</Link></Notice>;
  const options = (slots.data ?? []).filter((s) => s.id !== appt.slot.id);
  return (
    <div className="space-y-4">
      <Notice tone="info">Currently {dayLabel(appt.slot.startsAt)} at {timeLabel(appt.slot.startsAt)} with {appt.slot.session.professional.fullName}. You can move to any open time in {appt.department.name} at {appt.org.displayName}. {2 - appt.rescheduleCount} change{2 - appt.rescheduleCount === 1 ? '' : 's'} left.</Notice>
      <Card>
        <CardHeader title="Choose a new time" />
        <CardBody>{slots.isLoading ? <LoadingBlock rows={4} /> : slots.error ? <ErrorState error={slots.error} /> : <SlotPicker slots={options} onPick={setPick} selectedId={pick?.id} canUseFree={appt.usesBenefit} />}</CardBody>
      </Card>
      {go.error && <Notice tone="danger">{(go.error as Error).message}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="accent" disabled={!pick} loading={go.isPending} onClick={() => go.mutate()}>{pick ? `Move to ${dayLabel(pick.startsAt)}, ${timeLabel(pick.startsAt)}` : 'Pick a time'}</Button>
        <Link href={`/hospitals/appointments/${id}`} className="text-sm text-slate-600 hover:underline">Keep current time</Link>
      </div>
    </div>
  );
}

export default function ReschedulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Hospitals & OPD</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Reschedule appointment</h1>
      <RequireAuth>{() => <Reschedule id={id} />}</RequireAuth>
    </div>
  );
}

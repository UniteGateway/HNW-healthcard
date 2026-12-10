'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, ClipboardList, Stethoscope, UserCheck, Users } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Input, LoadingBlock, Notice, PageHeader, Select, Stat, Table, Td } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { dayKey, timeLabel, type Appointment } from '@/lib/opd';
import { AppointmentBadge } from '@/components/opd-ui';
import { useOrg } from '../org-context';
import { OpdTabs } from './opd-tabs';

interface Queue { date: string; items: Appointment[]; totals: Record<'total' | 'booked' | 'waiting' | 'inConsultation' | 'completed' | 'noShow' | 'cancelled', number> }
interface Depts { departments: Array<{ id: string; name: string }> }

export default function OpdQueue() {
  const { org, canOperate } = useOrg();
  const qc = useQueryClient();
  const [date, setDate] = useState(dayKey(new Date()));
  const [dept, setDept] = useState('');
  const [mine, setMine] = useState(false);
  const depts = useQuery({ queryKey: ['opd-depts', org.id], queryFn: () => api<Depts>(`/orgs/${org.id}/opd/departments`) });
  const q = useQuery({ queryKey: ['opd-queue', org.id, date, dept, mine], queryFn: () => api<Queue>(`/orgs/${org.id}/opd/queue${qs({ date: `${date}T12:00:00+05:30`, departmentId: dept, mine: mine ? 1 : '' })}`), refetchInterval: 15_000 });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'checkin' | 'IN_CONSULTATION' | 'NO_SHOW' }) =>
      action === 'checkin' ? api(`/orgs/${org.id}/opd/check-in`, { body: { appointmentId: id } }) : api(`/opd/appointments/${id}/status`, { body: { status: action } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['opd-queue', org.id] }),
  });
  const t = q.data?.totals;
  const isDoctor = q.data?.items.some((i) => i.treatingMe);
  return (
    <div>
      <PageHeader eyebrow="Hospital OPD" title="OPD clinic" description="Today’s appointments across departments. Patient details are visible to your hospital team only." />
      <OpdTabs orgId={org.id} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<CalendarClock />} label="Appointments" value={t?.total ?? '—'} hint={`${t?.cancelled ?? 0} cancelled`} />
        <Stat icon={<Users />} accent="gold" label="Waiting" value={t?.waiting ?? '—'} hint="Checked in" tone={t && t.waiting > 0 ? 'alert' : undefined} />
        <Stat icon={<Stethoscope />} accent="orange" label="With doctor" value={t?.inConsultation ?? '—'} />
        <Stat icon={<CheckCircle2 />} accent="green" label="Completed" value={t?.completed ?? '—'} hint={`${t?.noShow ?? 0} missed`} />
      </div>
      <div className="mt-5 flex flex-wrap items-end gap-3">
        <label className="text-sm"><span className="mb-1 block text-slate-500">Date</span><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 w-44" /></label>
        <label className="text-sm"><span className="mb-1 block text-slate-500">Department</span><Select value={dept} onChange={(e) => setDept(e.target.value)} className="h-10 w-56"><option value="">All departments</option>{depts.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></label>
        <label className="flex h-10 items-center gap-2 text-sm text-navy"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> My patients only</label>
      </div>
      {act.error && <Notice tone="danger" className="mt-4">{(act.error as Error).message}</Notice>}
      <div className="mt-4">
        {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data!.items.length === 0 ? (
          <EmptyState icon={<ClipboardList className="h-8 w-8" />} title="No appointments" description={mine && !isDoctor ? 'You have no OPD patients on this day. “My patients only” lists appointments for the doctor linked to your login.' : 'Nothing booked for this day yet.'} action={<Link className="text-sm font-medium text-orange-600 underline" href={`/partner/${org.id}/opd/sessions`}>Manage OPD sessions</Link>} />
        ) : (
          <Table head={['Time', 'Patient', 'Doctor', 'Status', '']}>
            {q.data!.items.map((a) => (
              <tr key={a.id} className={a.status === 'CHECKED_IN' ? 'bg-amber-50/50' : undefined}>
                <Td className="whitespace-nowrap font-semibold text-navy">{timeLabel(a.slot.startsAt)}</Td>
                <Td>
                  <Link href={`/partner/${org.id}/opd/appointments/${a.id}`} className="font-medium text-navy hover:underline">{a.patient?.name ?? 'Restricted'}</Link>
                  <p className="max-w-xs truncate text-xs text-slate-500">{a.code}{a.patient ? ` · ${a.patient.reason}` : ''}</p>
                </Td>
                <Td><p className="text-sm text-navy">{a.slot.session.professional.fullName}</p><p className="text-xs text-slate-500">{a.department.name}</p></Td>
                <Td><div className="flex flex-wrap items-center gap-1.5"><AppointmentBadge status={a.status} />{a.usesBenefit && <Badge tone="gold">Member benefit</Badge>}</div></Td>
                <Td className="whitespace-nowrap text-right">
                  {canOperate && a.status === 'BOOKED' && a.checkIn === 'OPEN' && <Button size="sm" variant="secondary" loading={act.isPending && act.variables?.id === a.id} onClick={() => act.mutate({ id: a.id, action: 'checkin' })}><UserCheck className="h-4 w-4" /> Check in</Button>}
                  {canOperate && a.status === 'CHECKED_IN' && <Button size="sm" variant="accent" loading={act.isPending && act.variables?.id === a.id} onClick={() => act.mutate({ id: a.id, action: 'IN_CONSULTATION' })}>Call in</Button>}
                  {canOperate && a.noShowAllowed && <Button size="sm" variant="ghost" onClick={() => confirm('Record this patient as a no-show?') && act.mutate({ id: a.id, action: 'NO_SHOW' })}>No-show</Button>}
                  {a.status === 'IN_CONSULTATION' && a.treatingMe && <Link href={`/partner/${org.id}/opd/appointments/${a.id}`} className="text-sm font-semibold text-orange-600 hover:underline">Write summary →</Link>}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    </div>
  );
}

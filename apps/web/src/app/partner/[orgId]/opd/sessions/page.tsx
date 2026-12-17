'use client';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Select, Table, Td } from '@hnw/ui';
import { buildSlots } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR, fromLocalInput } from '@/lib/format';
import { dayLabel, timeLabel } from '@/lib/opd';
import { useOrg } from '../../org-context';
import { OpdTabs } from '../opd-tabs';

interface Sess { id: string; startsAt: string; endsAt: string; slotMinutes: number; feePaise: number; status: string; department: { name: string }; professional: { fullName: string }; slotCount: number; capacity: number; booked: number; memberFreeSlots: number }
interface Dept { id: string; name: string; isActive: boolean; doctors: Array<{ id: string; fullName: string; verificationStatus: string }> }

export default function Sessions() {
  const { org, canAdmin } = useOrg();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['opd-sessions', org.id], queryFn: () => api<Sess[]>(`/orgs/${org.id}/opd/sessions`) });
  const depts = useQuery({ queryKey: ['opd-depts', org.id], queryFn: () => api<{ departments: Dept[] }>(`/orgs/${org.id}/opd/departments`) });
  const [f, setF] = useState({ departmentId: '', professionalId: '', date: '', start: '10:00', end: '13:00', slotMinutes: 15, memberFreeSlots: 0, fee: 500 });
  const dept = depts.data?.departments.find((d) => d.id === f.departmentId);
  const startsAt = f.date ? fromLocalInput(`${f.date}T${f.start}`) : null;
  const endsAt = f.date ? fromLocalInput(`${f.date}T${f.end}`) : null;
  const preview = useMemo(() => (startsAt && endsAt && endsAt > startsAt ? buildSlots(startsAt, endsAt, f.slotMinutes, f.memberFreeSlots).length : 0), [startsAt?.getTime(), endsAt?.getTime(), f.slotMinutes, f.memberFreeSlots]); // eslint-disable-line react-hooks/exhaustive-deps
  const create = useMutation({
    mutationFn: () => api(`/orgs/${org.id}/opd/sessions`, { body: { departmentId: f.departmentId, professionalId: f.professionalId, startsAt, endsAt, slotMinutes: f.slotMinutes, memberFreeSlots: f.memberFreeSlots, feePaise: Math.round(f.fee * 100), capacityPerSlot: 1 } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['opd-sessions', org.id] }),
  });
  const cancel = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api<{ appointmentsCancelled: number }>(`/orgs/${org.id}/opd/sessions/${id}/cancel`, { body: { reason } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['opd-sessions', org.id] }),
  });
  return (
    <div>
      <PageHeader eyebrow="Hospital OPD" title="OPD sessions & slot allocation" description="Open a doctor’s OPD block. HNW splits it into slots; the first slots can be reserved for HNW members using an OPD benefit under your agreement." />
      <OpdTabs orgId={org.id} />
      {canAdmin && (
        <Card className="mb-6 p-5">
          <form className="grid gap-4 md:grid-cols-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <Field label="Department" htmlFor="d"><Select id="d" value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value, professionalId: '' })}><option value="">Choose</option>{depts.data?.departments.filter((d) => d.isActive).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label="Doctor" htmlFor="p"><Select id="p" value={f.professionalId} onChange={(e) => setF({ ...f, professionalId: e.target.value })} disabled={!dept}><option value="">Choose</option>{dept?.doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}</Select></Field>
            <Field label="Date" htmlFor="dt"><Input id="dt" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="From" htmlFor="s"><Input id="s" type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field><Field label="To" htmlFor="e"><Input id="e" type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field></div>
            <Field label="Slot length" htmlFor="sl"><Select id="sl" value={f.slotMinutes} onChange={(e) => setF({ ...f, slotMinutes: Number(e.target.value) })}>{[10, 15, 20, 30].map((m) => <option key={m} value={m}>{m} minutes</option>)}</Select></Field>
            <Field label="Reserved for members" htmlFor="mf" hint="First N slots"><Input id="mf" type="number" min={0} max={preview || 0} value={f.memberFreeSlots} onChange={(e) => setF({ ...f, memberFreeSlots: Number(e.target.value) })} /></Field>
            <Field label="Consultation fee (₹)" htmlFor="fee" hint="Collected by the hospital"><Input id="fee" type="number" min={0} value={f.fee} onChange={(e) => setF({ ...f, fee: Number(e.target.value) })} /></Field>
            <div className="flex flex-col justify-end"><p className="mb-2 text-sm text-slate-600">{preview ? `${preview} slots` : 'Set a date and time'}</p><Button type="submit" variant="accent" loading={create.isPending} disabled={!f.professionalId || !preview}><CalendarPlus className="h-4 w-4" /> Open session</Button></div>
          </form>
          {create.error && <Notice tone="danger" className="mt-3">{(create.error as Error).message}</Notice>}
          {create.isSuccess && <Notice tone="success" className="mt-3">Session opened. Slots are bookable now.</Notice>}
        </Card>
      )}
      {cancel.data && <Notice tone="info" className="mb-4">Session cancelled. {cancel.data.appointmentsCancelled} patient(s) notified; any membership benefits were returned.</Notice>}
      {list.isLoading ? <LoadingBlock rows={6} /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data!.length === 0 ? <EmptyState title="No OPD sessions" description="Open a session above to start taking bookings." /> : (
        <Table head={['When', 'Doctor', 'Slots', 'Booked', 'Fee', '']}>
          {list.data!.map((s) => (
            <tr key={s.id} className={s.status === 'CANCELLED' ? 'opacity-50' : undefined}>
              <Td className="whitespace-nowrap"><p className="font-semibold text-navy">{dayLabel(s.startsAt)}</p><p className="text-xs text-slate-500">{timeLabel(s.startsAt)} – {timeLabel(s.endsAt)}</p></Td>
              <Td><p className="text-navy">{s.professional.fullName}</p><p className="text-xs text-slate-500">{s.department.name}</p></Td>
              <Td>{s.slotCount} × {s.slotMinutes} min{s.memberFreeSlots > 0 && <p className="text-xs text-amber-700">{s.memberFreeSlots} for members</p>}</Td>
              <Td><div className="h-2 w-24 overflow-hidden rounded-full bg-navy-50"><div className="h-full bg-orange" style={{ width: `${s.capacity ? (s.booked / s.capacity) * 100 : 0}%` }} /></div><p className="mt-1 text-xs text-slate-500">{s.booked} of {s.capacity}</p></Td>
              <Td>{formatINR(s.feePaise)}</Td>
              <Td className="text-right">{s.status === 'CANCELLED' ? <Badge>Cancelled</Badge> : canAdmin && new Date(s.endsAt) > new Date() && <Button size="sm" variant="ghost" onClick={() => { const reason = prompt('Reason for cancelling (sent to patients)'); if (reason && reason.trim().length >= 3) cancel.mutate({ id: s.id, reason }); }}>Cancel</Button>}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

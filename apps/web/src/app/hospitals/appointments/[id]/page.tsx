'use client';
import Link from 'next/link';
import { Suspense, use, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, Circle, FileText, Gift, MapPin, QrCode, Repeat, Send, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, LoadingBlock, Modal, Notice, Textarea, buttonClass, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime, formatINR } from '@/lib/format';
import { dayLabel, timeLabel, useAppointment, type AppointmentDetail } from '@/lib/opd';
import { AppointmentBadge, HospitalContact, OpdUrgentNotice } from '@/components/opd-ui';

function Timeline({ a }: { a: AppointmentDetail }) {
  const steps = [
    { label: 'Booked', at: a.createdAt, done: true },
    { label: 'Checked in', at: a.checkedInAt, done: !!a.checkedInAt },
    { label: 'With the doctor', at: a.consultStartedAt, done: !!a.consultStartedAt },
    { label: 'Summary ready', at: a.completedAt, done: a.status === 'COMPLETED' },
  ];
  if (a.status === 'CANCELLED' || a.status === 'NO_SHOW') return <Notice tone={a.status === 'CANCELLED' ? 'info' : 'warning'}>{a.status === 'CANCELLED' ? `Cancelled by ${a.cancelledBy === 'HOSPITAL' ? 'the hospital' : 'you'} on ${fmtDateTime(a.cancelledAt)}${a.cancelReason ? ` — ${a.cancelReason}` : ''}.` : 'This visit was recorded as missed.'}</Notice>;
  return (
    <ol className="grid gap-3 sm:grid-cols-4">
      {steps.map((s) => (
        <li key={s.label} className={cn('flex items-start gap-2 rounded-xl p-3 text-sm ring-1', s.done ? 'bg-emerald-50 ring-emerald-100' : 'bg-white ring-navy-100')}>
          {s.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" aria-hidden />}
          <span><span className="block font-medium text-navy">{s.label}</span>{s.done && s.at && <span className="text-xs text-slate-500">{timeLabel(s.at)}</span>}</span>
        </li>
      ))}
    </ol>
  );
}

function Detail({ id }: { id: string }) {
  const isNew = useSearchParams().get('new') === '1';
  const qc = useQueryClient();
  const q = useAppointment(id);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const cancel = useMutation({
    mutationFn: () => api<{ benefitRestored: boolean }>(`/opd/appointments/${id}/cancel`, { body: { reason } }),
    onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ['appointment', id] }); qc.invalidateQueries({ queryKey: ['member-home'] }); },
  });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  const doc = a.slot.session.professional;
  return (
    <div className="space-y-6">
      {isNew && a.status === 'BOOKED' && <Notice tone="success" title="Appointment confirmed">Show the QR code at the hospital reception when you arrive. Check-in opens 60 minutes before your time.</Notice>}
      {cancel.data && <Notice tone="info">Appointment cancelled.{cancel.data.benefitRestored ? ' Your OPD benefit has been returned to your card.' : ''}</Notice>}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title={<span className="flex flex-wrap items-center gap-2">{a.code} <AppointmentBadge status={a.status} />{a.usesBenefit && <Badge tone="gold"><Gift className="mr-1 inline h-3 w-3" />Membership benefit</Badge>}{a.isDemo && <Badge>Sample</Badge>}</span>} />
            <CardBody className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div><p className="text-xs text-slate-500">When</p><p className="flex items-center gap-2 font-semibold text-navy"><CalendarClock className="h-4 w-4 text-orange" aria-hidden />{dayLabel(a.slot.startsAt)}, {timeLabel(a.slot.startsAt)}</p></div>
                <div><p className="text-xs text-slate-500">Doctor</p><p className="font-semibold text-navy">{doc.fullName}</p><p className="text-xs text-slate-500">{a.department.name}</p></div>
                <div><p className="text-xs text-slate-500">Where</p><p className="flex items-start gap-2 text-sm text-navy"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange" aria-hidden />{a.org.displayName}{a.department.location ? ` · ${a.department.location}` : ''}</p></div>
                <div><p className="text-xs text-slate-500">Fee</p><p className="text-sm font-semibold text-navy">{a.usesBenefit ? 'Covered by your membership' : `${formatINR(a.feePaise)}, paid at the hospital`}</p></div>
              </div>
              {a.patient && <div className="rounded-xl bg-soft p-4 text-sm"><p><span className="text-slate-500">Patient:</span> <span className="font-medium text-navy">{a.patient.name}</span></p><p className="mt-1"><span className="text-slate-500">Reason:</span> {a.patient.reason}</p></div>}
              <Timeline a={a} />
            </CardBody>
          </Card>
          {a.status === 'COMPLETED' && (
            <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><FileText className="h-5 w-5" /></span><div><p className="font-semibold text-navy">Consultation summary</p><p className="text-sm text-slate-500">Recorded by {doc.fullName}</p></div></div>
              <Link href={`/hospitals/appointments/${a.id}/summary`} className={buttonClass({ variant: 'primary' })}>Open summary</Link>
            </Card>
          )}
          {a.referrals.length > 0 && (
            <Card>
              <CardHeader title="Referrals" />
              <CardBody className="space-y-3">
                {a.referrals.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-soft p-4">
                    <div><p className="flex items-center gap-2 font-semibold text-navy"><Send className="h-4 w-4 text-orange" aria-hidden />{r.label} <Badge tone={r.urgency === 'URGENT' ? 'danger' : r.urgency === 'SOON' ? 'warning' : 'neutral'}>{r.urgency.toLowerCase()}</Badge></p>{r.reason && <p className="mt-1 text-sm text-slate-600">{r.reason}</p>}</div>
                    <Link href={`/hospitals?specialty=${r.toSpecialty}`} className={buttonClass({ variant: 'secondary', size: 'sm' })}>Find a {r.label} OPD</Link>
                  </div>
                ))}
              </CardBody>
            </Card>
          )}
        </div>
        <aside className="space-y-4">
          {a.status === 'BOOKED' && (
            <Card className="p-5">
              <p className="font-semibold text-navy">At the hospital</p>
              <p className="mt-1 text-sm text-slate-600">{a.checkIn === 'EARLY' ? 'Check-in opens 60 minutes before your appointment.' : a.checkIn === 'OPEN' ? 'Check-in is open. Show your QR at reception.' : 'The check-in window has closed. Please contact the hospital.'}</p>
              <Link href={`/hospitals/appointments/${a.id}/qr`} className={buttonClass({ variant: 'accent', className: 'mt-4 w-full' })}><QrCode className="h-4 w-4" /> Show check-in QR</Link>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {a.canChange ? <Link href={`/hospitals/appointments/${a.id}/reschedule`} className={buttonClass({ variant: 'secondary', size: 'sm' })}><Repeat className="h-4 w-4" /> Reschedule</Link> : <span className="rounded-full px-3 py-2 text-center text-xs text-slate-400 ring-1 ring-slate-100">Reschedule closed</span>}
                {a.canCancel && <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><XCircle className="h-4 w-4" /> Cancel</Button>}
              </div>
              {!a.canChange && a.rescheduleCount >= 2 && <p className="mt-2 text-xs text-slate-500">Already rescheduled twice.</p>}
            </Card>
          )}
          <Card className="p-5"><p className="mb-2 font-semibold text-navy">{a.org.displayName}</p><HospitalContact org={a.org} /></Card>
          <OpdUrgentNotice />
        </aside>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Cancel this appointment?" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Keep it</Button><Button variant="danger" loading={cancel.isPending} disabled={reason.trim().length < 3} onClick={() => cancel.mutate()}>Cancel appointment</Button></>}>
        <div className="space-y-3">
          {a.usesBenefit && <Notice tone={a.benefitRestoredOnCancel ? 'success' : 'warning'}>{a.benefitRestoredOnCancel ? 'Your OPD benefit will be returned to your card.' : 'It is less than 2 hours to your appointment, so the OPD benefit used for it will not be returned.'}</Notice>}
          <Field label="Reason" htmlFor="cr" required><Textarea id="cr" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
          {cancel.error && <Notice tone="danger">{(cancel.error as Error).message}</Notice>}
        </div>
      </Modal>
    </div>
  );
}

export default function AppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link href="/hospitals/upcoming-appointments" className="text-sm text-slate-500 hover:text-navy">← My appointments</Link>
      <h1 className="mb-6 mt-2 text-3xl font-bold tracking-tight text-navy">OPD appointment</h1>
      <RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={6} />}><Detail id={id} /></Suspense>}</RequireAuth>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, CheckCircle2, Clock3, Gift, MessagesSquare, PhoneCall, Users, XCircle } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Stat, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { ago, fmtDateTime, fmtTime, fromLocalInput, toLocalInput } from '@/lib/format';
import { KIND_LABEL, MODE_LABEL, type QueueItem } from '@/lib/tele';
import { ConsultBadge, ModeIcon, patientLine } from '@/components/tele-ui';
import { IMG, WelcomeBanner, GlassStat } from '@/components/visuals';
import { useConsole } from './console-data';

function StatusControl() {
  const qc = useQueryClient();
  const c = useConsole().data!;
  const p = c.provider;
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() + 2 * 3_600_000)));
  const [picking, setPicking] = useState(false);
  const set = useMutation({
    mutationFn: (body: { status: string; nextOnlineAt?: Date }) => api<{ status: string; declined: number }>('/tele/doctor/presence', { body }),
    onSuccess: () => { setPicking(false); qc.invalidateQueries({ queryKey: ['tele'] }); },
  });
  const train = useMutation({ mutationFn: () => api('/tele/doctor/training', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['tele'] }) });
  const opts = [
    { v: 'ONLINE', label: 'Online', hint: 'Take patients now', cls: 'bg-emerald-500' },
    { v: 'SCHEDULED', label: 'Scheduled', hint: 'Online later', cls: 'bg-sky-500' },
    { v: 'OFFLINE', label: 'Offline', hint: 'Not available', cls: 'bg-slate-400' },
  ];
  const current = p.setStatus === 'BUSY' ? 'ONLINE' : p.setStatus;
  return (
    <Card>
      <CardHeader title="Your live status" description={p.status === 'BUSY' ? 'You are on a call. Patients see you as busy and keep their place in the queue.' : 'Patients see this instantly. Going offline releases waiting patients with a full refund.'} />
      <CardBody className="space-y-4">
        {c.problems.length > 0 && (
          <Notice tone="warning" title="You cannot go online yet">
            <ul className="list-disc pl-5">{c.problems.map((x) => <li key={x}>{x}</li>)}</ul>
            {!p.trainingDeclaredAt && <Button size="sm" className="mt-3" loading={train.isPending} onClick={() => train.mutate()}>I have completed the mandatory telemedicine training</Button>}
          </Notice>
        )}
        <div role="radiogroup" aria-label="Status" className="grid grid-cols-3 gap-2">
          {opts.map((o) => (
            <button key={o.v} type="button" role="radio" aria-checked={current === o.v} disabled={set.isPending} onClick={() => (o.v === 'SCHEDULED' ? setPicking(true) : set.mutate({ status: o.v }))} className={cn('rounded-2xl p-3 text-left ring-1 transition', current === o.v ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-navy-100 hover:ring-navy-300')}>
              <span className="flex items-center gap-2 font-semibold"><span className={cn('h-2.5 w-2.5 rounded-full', o.cls)} aria-hidden />{o.label}</span>
              <span className={cn('mt-0.5 block text-xs', current === o.v ? 'text-white/70' : 'text-slate-500')}>{o.v === 'SCHEDULED' && current === 'SCHEDULED' && p.nextOnlineAt ? fmtDateTime(p.nextOnlineAt) : o.hint}</span>
            </button>
          ))}
        </div>
        {set.data && set.data.declined > 0 && <Notice tone="info">{set.data.declined} waiting patient{set.data.declined === 1 ? ' was' : 's were'} released and refunded.</Notice>}
        {set.error && <Notice tone="danger">{(set.error as Error).message}</Notice>}
        <p className="text-xs text-slate-500">Last seen {ago(p.lastSeenAt)} · this console keeps you online while it is open.</p>
      </CardBody>
      <Modal open={picking} onClose={() => setPicking(false)} title="When will you be online?">
        <div className="space-y-4">
          <Field label="Next online (IST)" htmlFor="next" hint="Patients can book a time from then."><Input id="next" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setPicking(false)}>Cancel</Button><Button loading={set.isPending} onClick={() => set.mutate({ status: 'SCHEDULED', nextOnlineAt: fromLocalInput(when) })}>Set scheduled</Button></div>
        </div>
      </Modal>
    </Card>
  );
}

function Row({ it }: { it: QueueItem }) {
  const qc = useQueryClient();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const start = useMutation({ mutationFn: () => api(`/tele/doctor/consults/${it.id}/start`, { method: 'POST' }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['tele'] }); window.location.assign(`/portal/doctor/consultations/${it.id}`); } });
  const decline = useMutation({ mutationFn: () => api(`/tele/doctor/consults/${it.id}/decline`, { body: { reason } }), onSuccess: () => { setDeclining(false); qc.invalidateQueries({ queryKey: ['tele'] }); } });
  const live = it.status !== 'WAITING';
  return (
    <li className={cn('flex flex-wrap items-center gap-4 px-5 py-4', live && 'bg-orange-50/60')}>
      <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', live ? 'bg-orange text-white' : 'bg-navy-50 text-navy')}><ModeIcon mode={it.mode} className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-navy">{patientLine(it.patient)}{it.patient.guardian && <span className="font-normal text-slate-500"> · with guardian</span>}</p>
        <p className="truncate text-sm text-slate-600">{it.complaint}</p>
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
          <span className="font-mono">{it.code}</span><span>{KIND_LABEL[it.kind]} · {MODE_LABEL[it.mode]}</span>
          {it.scheduledFor ? <span><CalendarClock className="mr-0.5 inline h-3 w-3" />{fmtDateTime(it.scheduledFor)}</span> : <span><Clock3 className="mr-0.5 inline h-3 w-3" />waiting {ago(it.queuedAt).replace(' ago', '')}</span>}
          {it.expiresAt && it.status === 'WAITING' && <span>closes {fmtTime(it.expiresAt)}</span>}
          {it.covered && <span className="text-amber-700"><Gift className="mr-0.5 inline h-3 w-3" />member benefit</span>}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {live ? (
          <><ConsultBadge status={it.status} /><Link href={`/portal/doctor/consultations/${it.id}`} className="rounded-full bg-orange px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600">Open</Link></>
        ) : (
          <>
            <Button size="sm" variant="ghost" onClick={() => setDeclining(true)}><XCircle className="h-4 w-4" /> Decline</Button>
            <Button size="sm" variant="accent" disabled={!it.due} loading={start.isPending} onClick={() => start.mutate()}><PhoneCall className="h-4 w-4" /> {it.kind === 'SECOND_OPINION' ? 'Open case' : it.due ? 'Start' : 'Not yet due'}</Button>
          </>
        )}
      </div>
      {start.error && <p className="w-full text-sm text-red-700">{(start.error as Error).message}</p>}
      <Modal open={declining} onClose={() => setDeclining(false)} title="Decline this consultation?">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">The patient is told your reason and refunded in full.</p>
          <Field label="Reason for the patient" htmlFor={`d-${it.id}`} required><Input id={`d-${it.id}`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Needs an in-person examination" /></Field>
          {decline.error && <Notice tone="danger">{(decline.error as Error).message}</Notice>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setDeclining(false)}>Back</Button><Button variant="danger" disabled={reason.trim().length < 3} loading={decline.isPending} onClick={() => decline.mutate()}>Decline</Button></div>
        </div>
      </Modal>
    </li>
  );
}

export default function DoctorConsole() {
  const c = useConsole().data!;
  const q = useQuery({ queryKey: ['tele', 'queue'], queryFn: () => api<{ status: string; items: QueueItem[] }>('/tele/doctor/queue'), refetchInterval: 5_000 });
  const items = q.data?.items ?? [];
  const live = items.filter((i) => i.status !== 'WAITING');
  const due = items.filter((i) => i.status === 'WAITING' && i.due && i.kind !== 'SECOND_OPINION');
  const later = items.filter((i) => i.status === 'WAITING' && !i.due);
  const cases = items.filter((i) => i.status === 'WAITING' && i.kind === 'SECOND_OPINION');
  const first = c.provider.name.replace(/\s*\(Sample\)/, '');
  return (
    <div className="space-y-6">
      <WelcomeBanner image={IMG.doctorClinic} eyebrow="Telemedicine" title={`Good to see you, ${first}`} description="Your queue updates live. Start the next patient when you are ready; notes complete the consultation." aside={<div className="grid grid-cols-2 gap-2"><GlassStat value={due.length} label="Waiting now" /><GlassStat value={c.today.completed} label="Completed today" /></div>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Waiting" value={due.length} icon={<Users className="h-5 w-5" />} accent="orange" tone={due.length ? 'alert' : undefined} hint="Ready to start" />
        <Stat label="In consultation" value={live.length} icon={<PhoneCall className="h-5 w-5" />} accent="navy" hint="Including notes pending" />
        <Stat label="Second-opinion cases" value={cases.length} icon={<MessagesSquare className="h-5 w-5" />} accent="gold" hint="Reply within 48 h" />
        <Stat label="Completed today" value={c.today.completed} icon={<CheckCircle2 className="h-5 w-5" />} accent="green" hint={`${c.today.missed} missed or declined`} />
      </div>
      <StatusControl />
      <Card>
        <CardHeader title="Consultation queue" description="In order of arrival. Scheduled patients appear when their time is near." />
        {q.isLoading ? <CardBody><LoadingBlock rows={4} /></CardBody> : q.error ? <CardBody><ErrorState error={q.error} onRetry={() => q.refetch()} /></CardBody> : live.length + due.length === 0 ? (
          <CardBody><EmptyState icon={<Users className="h-8 w-8" />} title="No one is waiting" description={c.provider.status === 'ONLINE' ? 'New patients appear here instantly.' : 'Go online to start receiving patients.'} /></CardBody>
        ) : (
          <ul className="divide-y divide-navy-50">{[...live, ...due].map((it) => <Row key={it.id} it={it} />)}</ul>
        )}
      </Card>
      {cases.length > 0 && <Card><CardHeader title="Second-opinion cases" description="Written reviews. No prescriptions." /><ul className="divide-y divide-navy-50">{cases.map((it) => <Row key={it.id} it={it} />)}</ul></Card>}
      {later.length > 0 && <Card><CardHeader title="Scheduled later" /><ul className="divide-y divide-navy-50">{later.map((it) => <Row key={it.id} it={it} />)}</ul></Card>}
      {c.provider.isDemo && <p className="flex items-center gap-1 text-xs text-slate-400"><AlertTriangle className="h-3 w-3" />Sample doctor profile; patients and consultations are fictional.</p>}
    </div>
  );
}

'use client';
import Link from 'next/link';
import { Suspense, use, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, Clock3, FilePlus2, FileText, Gift, Repeat, Users } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Textarea, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { fmtDate, fmtDateTime, fmtTime, formatINR } from '@/lib/format';
import { KIND_LABEL, MODE_LABEL, hasRx, useConsult, type Consult } from '@/lib/tele';
import { Avatar, CallStage, ChatPanel, ConsultBadge, ModeIcon, Stars, StatusPill, TeleUrgentNotice, patientLine } from '@/components/tele-ui';

function Waiting({ c }: { c: Consult }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const cancel = useMutation({ mutationFn: () => api(`/tele/consults/${c.id}/cancel`, { body: { reason } }), onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ['tele'] }); } });
  return (
    <Card className="overflow-hidden">
      <div className="bg-gradient-to-br from-navy to-navy-600 p-6 text-white">
        {c.kind === 'SECOND_OPINION' ? (
          <><p className="text-sm text-white/70">Your case has been sent</p><p className="mt-1 text-2xl font-bold">{c.doctor.name} will review it</p><p className="mt-1 text-sm text-white/70">Usually within 48 hours. You will be notified when the doctor opens your case.</p></>
        ) : c.scheduledFor ? (
          <><p className="text-sm text-white/70">Scheduled for</p><p className="mt-1 text-2xl font-bold">{fmtDateTime(c.scheduledFor)}</p><p className="mt-1 text-sm text-white/70">Keep this page open a few minutes before; the doctor starts the call.</p></>
        ) : (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-sm text-white/70">Your place in the queue</p><p className="mt-1 text-5xl font-bold">{c.queue?.position ?? '—'}</p></div>
            <div className="text-right"><p className="text-sm text-white/70">Estimated wait</p><p className="text-2xl font-semibold">{c.queue ? (c.queue.waitMinutes === 0 ? 'You are next' : `~${c.queue.waitMinutes} min`) : '—'}</p></div>
          </div>
        )}
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white/10 p-3">
          <Avatar name={c.doctor.name} status={c.doctor.status} size="sm" />
          <div className="min-w-0 text-sm"><p className="font-semibold">{c.doctor.name}</p><p className="text-white/70">{c.doctor.specialtyLabel}</p></div>
          <StatusPill status={c.doctor.status} className="ml-auto bg-white" />
        </div>
      </div>
      <CardBody className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-slate-600"><Clock3 className="mr-1 inline h-4 w-4" aria-hidden />If the doctor cannot take you by {c.expiresAt ? fmtTime(c.expiresAt) : '—'}, the request closes and {c.feePaise > 0 ? 'your payment is refunded in full' : 'your benefit is returned'}.</p>
        <Button variant="secondary" onClick={() => setOpen(true)}>Cancel request</Button>
      </CardBody>
      <Modal open={open} onClose={() => setOpen(false)} title="Cancel this consultation?">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">{c.feePaise > 0 ? `${formatINR(c.feePaise)} will be refunded in full.` : c.covered ? 'Your membership benefit will be returned.' : 'Nothing has been charged.'}</p>
          <Field label="Reason" htmlFor="r" required><Input id="r" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          {cancel.error && <Notice tone="danger">{(cancel.error as Error).message}</Notice>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Keep it</Button><Button variant="danger" loading={cancel.isPending} disabled={reason.trim().length < 3} onClick={() => cancel.mutate()}>Cancel consultation</Button></div>
        </div>
      </Modal>
    </Card>
  );
}

function Shares({ c }: { c: Consult }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [adding, setAdding] = useState(false);
  const [recordId, setRecordId] = useState('');
  const vault = useQuery({ queryKey: ['records', 'mine'], enabled: adding, queryFn: () => api<Array<{ id: string; title: string; recordDate: string; file: { name: string } | null }>>('/records') });
  const open = c.status === 'WAITING' || c.status === 'IN_CALL' || c.status === 'NOTES_PENDING';
  const add = useMutation({ mutationFn: () => api(`/tele/consults/${c.id}/shares`, { body: recordId ? { recordId } : { title, content } }), onSuccess: () => { setTitle(''); setContent(''); setRecordId(''); setAdding(false); qc.invalidateQueries({ queryKey: ['tele', 'consult', c.id] }); } });
  const revoke = useMutation({ mutationFn: (sid: string) => api(`/tele/consults/${c.id}/shares/${sid}/revoke`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['tele', 'consult', c.id] }) });
  return (
    <Card>
      <CardHeader title="Shared medical reports" description="Only this doctor can see them. Revoke access at any time." action={open && !adding ? <Button size="sm" variant="secondary" onClick={() => setAdding(true)}><FilePlus2 className="h-4 w-4" /> Share</Button> : undefined} />
      <CardBody className="space-y-3">
        {adding && (
          <form className="space-y-3 rounded-2xl bg-soft p-4" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
            <Field label="From your medical vault" htmlFor="sv" hint={vault.data && !vault.data.length ? 'Your vault is empty. Upload a report in Medical vault, or type the values below.' : 'The doctor can open this file until you revoke access, and for 7 days after the consultation.'}>
              <Select id="sv" value={recordId} onChange={(e) => setRecordId(e.target.value)}><option value="">Type the values instead</option>{vault.data?.map((r) => <option key={r.id} value={r.id}>{r.title} · {fmtDate(r.recordDate)}{r.file ? ' · file' : ''}</option>)}</Select>
            </Field>
            {!recordId && <>
              <Field label="Report title" htmlFor="st" required><Input id="st" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Blood test, 2 Dec" /></Field>
              <Field label="Results or notes" htmlFor="sc" hint="Type or paste the values." required><Textarea id="sc" rows={4} value={content} onChange={(e) => setContent(e.target.value)} /></Field>
            </>}
            {add.error && <Notice tone="danger">{(add.error as Error).message}</Notice>}
            <div className="flex gap-2"><Button type="submit" loading={add.isPending} disabled={!recordId && (title.trim().length < 2 || content.trim().length < 2)}>Share with doctor</Button><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
          </form>
        )}
        {c.shares.length === 0 && !adding ? <p className="text-sm text-slate-500">No reports shared.</p> : c.shares.map((s) => (
          <div key={s.id} className="flex items-start justify-between gap-3 rounded-2xl bg-white p-3 ring-1 ring-navy-100">
            <div className="min-w-0 text-sm">
              <p className="flex items-center gap-1.5 font-medium text-navy"><FileText className="h-4 w-4 text-orange" aria-hidden />{s.title}</p>
              {s.content && <p className="mt-1 whitespace-pre-wrap text-slate-600">{s.content}</p>}
              {s.hasFile && <p className="mt-1 text-xs text-slate-500">From your medical vault{s.recordId ? <> · <Link className="underline" href={`/diagnostics/records/${s.recordId}`}>see who opened it</Link></> : null}</p>}
              <p className="mt-1 text-xs text-slate-400">Shared {fmtDateTime(s.createdAt)}{s.revokedAt ? ` · access revoked ${fmtDateTime(s.revokedAt)}` : ''}</p>
            </div>
            {!s.revokedAt && <Button size="sm" variant="ghost" loading={revoke.isPending && revoke.variables === s.id} onClick={() => revoke.mutate(s.id)}>Revoke</Button>}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function Feedback({ c }: { c: Consult }) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const send = useMutation({ mutationFn: () => api(`/tele/consults/${c.id}/feedback`, { body: { rating, comment: comment || undefined } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['tele', 'consult', c.id] }) });
  if (c.feedback) return <Card><CardBody className="flex items-center gap-3 text-sm"><Stars value={c.feedback.rating} size="sm" /><span className="text-slate-600">Thank you for your feedback.{c.feedback.comment ? ` “${c.feedback.comment}”` : ''}</span></CardBody></Card>;
  return (
    <Card>
      <CardHeader title="How was your consultation?" description="Ratings are shown on the doctor’s profile without your name." />
      <CardBody className="space-y-3">
        <Stars value={rating} onChange={setRating} />
        <Textarea aria-label="Comment (optional)" rows={2} placeholder="Anything others should know? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} />
        {send.error && <Notice tone="danger">{(send.error as Error).message}</Notice>}
        <Button disabled={!rating} loading={send.isPending} onClick={() => send.mutate()}>Submit rating</Button>
      </CardBody>
    </Card>
  );
}

function Room({ id }: { id: string }) {
  const isNew = useSearchParams().get('new') === '1';
  useRealtime();
  const q = useConsult(id);
  if (q.isLoading) return <div className="mx-auto max-w-6xl p-6"><LoadingBlock rows={8} /></div>;
  if (q.error) return <div className="mx-auto max-w-6xl p-6"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>;
  const c = q.data!;
  const live = c.status === 'IN_CALL';
  const chatOpen = c.status === 'IN_CALL' || c.status === 'NOTES_PENDING';
  const unserved = c.status === 'CANCELLED' || c.status === 'EXPIRED' || c.status === 'DECLINED';
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/telemedicine/consultation-history" className="text-sm text-slate-500 hover:text-navy">← My consultations</Link>
          <h1 className="mt-1 text-2xl font-bold text-navy">{KIND_LABEL[c.kind]} · {c.doctor.name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600"><span className="font-mono">{c.code}</span><span className="inline-flex items-center gap-1"><ModeIcon mode={c.mode} className="h-4 w-4" />{MODE_LABEL[c.mode]}</span>{c.covered && <Badge tone="gold"><Gift className="mr-1 inline h-3 w-3" />{c.kind === 'FOLLOW_UP' ? 'Free follow-up' : 'Membership benefit'}</Badge>}{c.isDemo && <Badge>Sample</Badge>}</p>
        </div>
        <ConsultBadge status={c.status} />
      </div>
      {isNew && c.status === 'WAITING' && <Notice tone="success" title="Request received"><CheckCircle2 className="mr-1 inline h-4 w-4" />{c.feePaise > 0 ? `${formatINR(c.feePaise)} paid (test mode). ` : ''}We have told the doctor. This page updates by itself.</Notice>}
      {unserved && <Notice tone="info" title={c.status === 'CANCELLED' ? 'Cancelled' : c.status === 'EXPIRED' ? 'The doctor could not take this request in time' : 'The doctor could not take this consultation'}>{c.closedReason && c.status !== 'EXPIRED' ? `${c.closedReason}. ` : ''}{c.refunded ? `${formatINR(c.feePaise)} has been refunded in full.` : c.covered ? 'Your membership benefit has been returned.' : ''} <Link className="underline" href="/telemedicine/available-doctors">Choose another doctor</Link></Notice>}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {c.status === 'WAITING' && <Waiting c={c} />}
          {live && c.mode !== 'CHAT' && <CallStage consultId={c.id} mode={c.mode} otherName={c.doctor.name} selfName={c.patient?.patientName ?? 'You'} startedAt={c.startedAt} live role="patient" />}
          {live && c.mode === 'CHAT' && <Notice tone="info" title={c.kind === 'SECOND_OPINION' ? 'The doctor is reviewing your case' : 'Your chat consultation has started'}>Reply in the chat. The doctor will write notes when finished.</Notice>}
          {c.status === 'NOTES_PENDING' && <Notice tone="info" title="The call has ended">{c.doctor.name} is writing your consultation notes. You can still send a message.</Notice>}

          {c.notes && (
            <Card>
              <CardHeader title="Consultation notes" description={`${c.notes.doctorName} · ${fmtDateTime(c.notes.recordedAt)}`} />
              <CardBody className="space-y-3 text-sm">
                <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">History</p><p className="whitespace-pre-wrap text-slate-800">{c.notes.history}</p></div>
                {c.notes.examination && <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Observations</p><p className="whitespace-pre-wrap text-slate-800">{c.notes.examination}</p></div>}
                <div className="rounded-2xl bg-navy-50 p-3"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{c.kind === 'SECOND_OPINION' ? 'Opinion' : 'Doctor’s assessment'}</p><p className="font-medium text-navy">{c.notes.provisionalDiagnosis}</p></div>
                <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Advice</p><p className="whitespace-pre-wrap text-slate-800">{c.notes.advice}</p></div>
                {c.notes.investigations && <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Suggested tests</p><p className="text-slate-800">{c.notes.investigations}</p></div>}
                {c.notes.referInPerson && <Notice tone="warning">The doctor advises an in-person visit. <Link className="underline" href="/hospitals">Book an OPD appointment</Link></Notice>}
              </CardBody>
            </Card>
          )}
          {hasRx(c.prescription) && (
            <Card>
              <CardBody className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-50 text-orange-600"><FileText className="h-5 w-5" aria-hidden /></span><div><p className="font-semibold text-navy">e-Prescription {c.prescription.code}</p><p className="text-sm text-slate-500">{c.prescription.body.items.length} medicine{c.prescription.body.items.length === 1 ? '' : 's'} · valid until {fmtDateTime(c.prescription.validUntil)}</p></div></div>
                <Link href={`/telemedicine/prescriptions/${c.prescription.id}`} className={buttonClass({ variant: 'secondary' })}>View and print</Link>
              </CardBody>
            </Card>
          )}
          {c.followUp && (
            <Card>
              <CardBody className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><Repeat className="h-5 w-5" aria-hidden /></span><div><p className="font-semibold text-navy">Follow-up by {fmtDateTime(c.followUp.by)}</p><p className="text-sm text-slate-500">{c.followUp.booked ? 'Booked.' : c.followUp.open ? 'Free with the same doctor.' : 'The free follow-up window has closed.'}</p></div></div>
                {c.followUp.open && !c.followUp.booked && <Link href={`/telemedicine/doctors/${c.doctor.id}?followUpOf=${c.id}`} className={buttonClass({ variant: 'accent' })}><CalendarClock className="h-4 w-4" /> Book free follow-up</Link>}
              </CardBody>
            </Card>
          )}
          {c.status === 'COMPLETED' && <Feedback c={c} />}
          <Shares c={c} />
        </div>

        <div className="space-y-6">
          <Card className="flex flex-col overflow-hidden">
            <CardHeader title="Chat" description={chatOpen ? 'Messages are encrypted and kept with your record.' : c.status === 'WAITING' ? 'Opens when the doctor starts.' : 'Transcript'} />
            <ChatPanel consultId={c.id} canSend={chatOpen} emptyHint={c.status === 'WAITING' ? 'The chat opens when your consultation starts.' : undefined} />
          </Card>
          <Card>
            <CardHeader title="Patient" />
            <CardBody className="space-y-2 text-sm">
              {c.patient && <p className="flex items-center gap-2 font-medium text-navy"><Users className="h-4 w-4 text-slate-400" aria-hidden />{patientLine(c.patient)}</p>}
              {c.patient?.guardianName && <p className="text-slate-600">Guardian: {c.patient.guardianName}</p>}
              {c.patient && <p className="whitespace-pre-wrap text-slate-600">{c.patient.complaint}</p>}
              <p className="text-xs text-slate-400">Requested {fmtDateTime(c.queuedAt)} · consent recorded</p>
              <p className="text-xs text-slate-400">{c.feePaise > 0 ? `${formatINR(c.feePaise)} paid${c.refunded ? ' · refunded' : ''}` : c.kind === 'FOLLOW_UP' ? 'Free follow-up' : c.covered ? 'Covered by membership' : ''}</p>
            </CardBody>
          </Card>
          <TeleUrgentNotice compact />
        </div>
      </div>
    </div>
  );
}

export default function ConsultationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RequireAuth>{() => <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><Room id={id} /></Suspense>}</RequireAuth>;
}

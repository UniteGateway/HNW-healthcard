'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, PhoneCall, PhoneOff, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { RX_LIST_LABEL, canOrderFromVisit, checkPrescription, type RxList } from '@hnw/validation';
import { VisitTestOrders } from '@/components/test-order-ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { KIND_LABEL, MODE_LABEL, hasRx, useConsult, type Consult, type RxItem } from '@/lib/tele';
import { CallStage, ChatPanel, ConsultBadge, ModeIcon, PrescriptionView, patientLine } from '@/components/tele-ui';

function NotesForm({ c }: { c: Consult }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ history: c.patient?.complaint ?? '', examination: '', provisionalDiagnosis: '', advice: '', investigations: '', followUpInDays: '', referInPerson: false });
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => api(`/tele/doctor/consults/${c.id}/notes`, { body: { ...f, examination: f.examination || undefined, investigations: f.investigations || undefined, followUpInDays: f.followUpInDays ? Number(f.followUpInDays) : undefined } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tele'] }),
  });
  const so = c.kind === 'SECOND_OPINION';
  return (
    <Card>
      <CardHeader title={so ? 'Written opinion' : 'Consultation notes'} description="Saving completes the consultation. The patient sees these notes." />
      <CardBody>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="History" htmlFor="h" required><Textarea id="h" rows={3} value={f.history} onChange={(e) => set('history', e.target.value)} /></Field>
          <Field label={so ? 'Review of reports' : 'Observations (what you could see or hear)'} htmlFor="ex"><Textarea id="ex" rows={2} value={f.examination} onChange={(e) => set('examination', e.target.value)} /></Field>
          <Field label={so ? 'Opinion' : 'Provisional diagnosis'} htmlFor="dx" required><Input id="dx" value={f.provisionalDiagnosis} onChange={(e) => set('provisionalDiagnosis', e.target.value)} /></Field>
          <Field label="Advice to the patient" htmlFor="adv" required><Textarea id="adv" rows={3} value={f.advice} onChange={(e) => set('advice', e.target.value)} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Suggested tests" htmlFor="inv"><Input id="inv" value={f.investigations} onChange={(e) => set('investigations', e.target.value)} /></Field>
            <Field label="Follow up in (days)" htmlFor="fu" hint="The follow-up is free for the patient."><Input id="fu" type="number" min={1} max={90} value={f.followUpInDays} onChange={(e) => set('followUpInDays', e.target.value)} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-navy"><input type="checkbox" checked={f.referInPerson} onChange={(e) => set('referInPerson', e.target.checked)} /> Advise an in-person visit</label>
          {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
          <Button type="submit" loading={save.isPending} disabled={f.history.trim().length < 3 || f.provisionalDiagnosis.trim().length < 2 || f.advice.trim().length < 3}>Save notes and complete</Button>
        </form>
      </CardBody>
    </Card>
  );
}

const blank = (): RxItem => ({ name: '', strength: '', dose: '', frequency: '', durationDays: 5, instructions: '', list: 'O' });

function RxForm({ c }: { c: Consult }) {
  const qc = useQueryClient();
  const [diagnosis, setDiagnosis] = useState(c.notes?.provisionalDiagnosis ?? '');
  const [items, setItems] = useState<RxItem[]>([blank()]);
  const [advice, setAdvice] = useState('');
  const [inPersonSeen, setInPersonSeen] = useState(false);
  const upd = (i: number, patch: Partial<RxItem>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const check = checkPrescription(items.filter((i) => i.name.trim()), { mode: c.mode, followUp: c.kind === 'FOLLOW_UP', inPersonSeen, kind: c.kind });
  const issue = useMutation({
    mutationFn: () => api(`/tele/doctor/consults/${c.id}/prescription`, { body: { diagnosis, items: items.map((i) => ({ ...i, strength: i.strength || undefined, instructions: i.instructions || undefined })), advice: advice || undefined, inPersonSeen } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tele'] }),
  });
  return (
    <Card>
      <CardHeader title="e-Prescription" description={`${MODE_LABEL[c.mode]} ${c.kind === 'FOLLOW_UP' ? 'follow-up' : 'consultation'}: ${c.mode === 'VIDEO' || c.kind === 'FOLLOW_UP' ? 'Lists O and A allowed' : 'List O only'}${c.kind === 'FOLLOW_UP' ? '; List B if you have seen the patient in person for this condition' : ''}.`} />
      <CardBody>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); issue.mutate(); }}>
          <Field label="Diagnosis" htmlFor="rxd" required><Input id="rxd" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} /></Field>
          {items.map((it, i) => (
            <div key={i} className="space-y-3 rounded-2xl bg-soft p-4">
              <div className="flex items-center justify-between"><p className="text-sm font-semibold text-navy">Medicine {i + 1}</p>{items.length > 1 && <Button type="button" size="sm" variant="ghost" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></Button>}</div>
              <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                <Input aria-label="Medicine (generic name)" placeholder="Generic name" value={it.name} onChange={(e) => upd(i, { name: e.target.value })} />
                <Input aria-label="Strength" placeholder="Strength" value={it.strength} onChange={(e) => upd(i, { strength: e.target.value })} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input aria-label="Dose" placeholder="Dose, e.g. 1 tablet" value={it.dose} onChange={(e) => upd(i, { dose: e.target.value })} />
                <Input aria-label="Frequency" placeholder="Frequency" value={it.frequency} onChange={(e) => upd(i, { frequency: e.target.value })} />
                <Input aria-label="Days" type="number" min={1} max={90} value={it.durationDays} onChange={(e) => upd(i, { durationDays: Number(e.target.value) })} />
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_260px]">
                <Input aria-label="Instructions" placeholder="Instructions (optional)" value={it.instructions} onChange={(e) => upd(i, { instructions: e.target.value })} />
                <Select aria-label="Telemedicine list" value={it.list} onChange={(e) => upd(i, { list: e.target.value as RxList })}>{(['O', 'A', 'B'] as RxList[]).map((l) => <option key={l} value={l}>{RX_LIST_LABEL[l]}</option>)}</Select>
              </div>
            </div>
          ))}
          {items.length < 10 && <Button type="button" variant="secondary" size="sm" onClick={() => setItems((xs) => [...xs, blank()])}><Plus className="h-4 w-4" /> Add medicine</Button>}
          <Field label="Advice" htmlFor="rxa"><Textarea id="rxa" rows={2} value={advice} onChange={(e) => setAdvice(e.target.value)} /></Field>
          {c.kind === 'FOLLOW_UP' && <label className="flex items-center gap-2 text-sm text-navy"><input type="checkbox" checked={inPersonSeen} onChange={(e) => setInPersonSeen(e.target.checked)} /> I have examined this patient in person for this condition</label>}
          {!check.ok && <Notice tone="warning"><ul className="list-disc pl-5">{check.problems.map((p) => <li key={p}>{p}</li>)}</ul></Notice>}
          {issue.error && <Notice tone="danger">{(issue.error as Error).message}</Notice>}
          <Button type="submit" variant="accent" loading={issue.isPending} disabled={!check.ok || diagnosis.trim().length < 2 || items.some((i) => !i.name.trim() || !i.dose.trim() || !i.frequency.trim())}>Sign and issue prescription</Button>
          <p className="text-xs text-slate-500">Issuing uses your verified registration. Controlled substances (Schedule X / NDPS) are blocked.</p>
        </form>
      </CardBody>
    </Card>
  );
}

function Room({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useConsult(id);
  const act = useMutation({ mutationFn: (a: 'start' | 'end') => api(`/tele/doctor/consults/${id}/${a}`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['tele'] }) });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data!;
  if (c.viewer !== 'doctor') return <Notice tone="warning">Only the treating doctor can open this consultation here.</Notice>;
  const live = c.status === 'IN_CALL';
  const writing = c.status === 'IN_CALL' || c.status === 'NOTES_PENDING';
  const canRx = c.kind !== 'SECOND_OPINION' && !c.prescription && (writing || (c.status === 'COMPLETED' && !!c.completedAt && Date.now() - new Date(c.completedAt).getTime() < 86_400_000));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/portal/doctor" className="text-sm text-slate-500 hover:text-navy">← Queue</Link>
          <h1 className="mt-1 text-2xl font-bold text-navy">{c.patient ? patientLine(c.patient) : 'Patient'}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600"><span className="font-mono">{c.code}</span><span>{KIND_LABEL[c.kind]}</span><span className="inline-flex items-center gap-1"><ModeIcon mode={c.mode} className="h-4 w-4" />{MODE_LABEL[c.mode]}</span>{c.followUpOf && <Badge tone="info">Follow-up of {c.followUpOf.code}</Badge>}{c.isDemo && <Badge>Sample</Badge>}</p>
        </div>
        <div className="flex items-center gap-2">
          <ConsultBadge status={c.status} />
          {c.status === 'WAITING' && <Button variant="accent" loading={act.isPending} onClick={() => act.mutate('start')}><PhoneCall className="h-4 w-4" /> {c.kind === 'SECOND_OPINION' ? 'Open case' : 'Start consultation'}</Button>}
          {live && <Button variant="danger" loading={act.isPending} onClick={() => act.mutate('end')}><PhoneOff className="h-4 w-4" /> End call</Button>}
        </div>
      </div>
      {act.error && <Notice tone="danger">{(act.error as Error).message}</Notice>}
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {live && c.mode !== 'CHAT' && <CallStage consultId={c.id} mode={c.mode} otherName={c.patient?.patientName ?? 'Patient'} selfName={c.doctor.name} startedAt={c.startedAt} live role="doctor" />}
          <Card>
            <CardHeader title="Patient summary" />
            <CardBody className="grid gap-3 text-sm sm:grid-cols-2">
              <div><p className="text-slate-500">Patient</p><p className="font-medium text-navy">{c.patient && patientLine(c.patient)}</p>{c.patient?.guardianName && <p className="text-slate-600">Guardian present: {c.patient.guardianName}</p>}</div>
              <div><p className="text-slate-500">Requested</p><p className="font-medium text-navy">{fmtDateTime(c.queuedAt)}{c.scheduledFor ? ` · for ${fmtDateTime(c.scheduledFor)}` : ''}</p><p className="text-slate-600">Consent recorded</p></div>
              <div className="sm:col-span-2"><p className="text-slate-500">{c.kind === 'SECOND_OPINION' ? 'Case and question' : 'Presenting complaint'}</p><p className="whitespace-pre-wrap text-navy">{c.patient?.complaint}</p></div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Reports shared by the patient" description="The patient can revoke access at any time." />
            <CardBody className="space-y-3">
              {c.shares.length === 0 ? <p className="text-sm text-slate-500">Nothing shared.</p> : c.shares.map((s) => (
                <div key={s.id} className="rounded-2xl bg-soft p-3 text-sm"><p className="flex items-center gap-1.5 font-medium text-navy"><FileText className="h-4 w-4 text-orange" aria-hidden />{s.title}</p>{s.content && <p className="mt-1 whitespace-pre-wrap text-slate-700">{s.content}</p>}{s.hasFile && <a className="mt-1 inline-block text-sm font-medium text-orange-600 underline" href={`/api/tele/consults/${c.id}/shares/${s.id}/file`} target="_blank" rel="noreferrer">Open file</a>}<p className="mt-1 text-xs text-slate-400">{fmtDateTime(s.createdAt)}{s.hasFile ? ' · opening is recorded in the patient’s access history' : ''}</p></div>
              ))}
            </CardBody>
          </Card>
          {writing && <NotesForm c={c} />}
          {c.notes && (
            <Card><CardHeader title="Notes" description={fmtDateTime(c.notes.recordedAt)} /><CardBody className="space-y-2 text-sm"><p><span className="text-slate-500">Assessment:</span> <span className="font-medium text-navy">{c.notes.provisionalDiagnosis}</span></p><p className="whitespace-pre-wrap">{c.notes.advice}</p></CardBody></Card>
          )}
          {canRx && <RxForm c={c} />}
          {hasRx(c.prescription) && <PrescriptionView rx={c.prescription.body} />}
          {c.status !== 'WAITING' && c.kind !== 'SECOND_OPINION' && <VisitTestOrders source="tele" visitId={c.id} canOrder={['IN_CALL', 'NOTES_PENDING', 'COMPLETED'].includes(c.status) && canOrderFromVisit(c.endedAt ? new Date(c.endedAt) : null)} />}
        </div>
        <div className="space-y-6">
          <Card className="flex flex-col overflow-hidden"><CardHeader title="Chat with patient" /><ChatPanel consultId={c.id} canSend={writing} emptyHint={c.status === 'WAITING' ? 'Start the consultation to open the chat.' : undefined} /></Card>
          <Notice tone="info">Your earnings depend only on completed consultations — never on prescriptions, tests or referrals.</Notice>
        </div>
      </div>
    </div>
  );
}

export default function DoctorConsultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Room id={id} />;
}

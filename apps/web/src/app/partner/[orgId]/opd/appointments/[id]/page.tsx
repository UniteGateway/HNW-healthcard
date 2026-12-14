'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Lock, Send } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea, buttonClass } from '@hnw/ui';
import { SPECIALTIES, canOrderFromVisit } from '@hnw/validation';
import { VisitTestOrders } from '@/components/test-order-ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { dayLabel, isSummary, timeLabel, useAppointment } from '@/lib/opd';
import { AppointmentBadge } from '@/components/opd-ui';
import { useOrg } from '../../../org-context';

const num = (v: string) => (v.trim() === '' ? undefined : Number(v));

function SummaryForm({ id }: { id: string }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ chiefComplaint: '', findings: '', assessment: '', advice: '', followUpInDays: '', bpS: '', bpD: '', pulse: '', temp: '', spo2: '', weight: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => {
      const vitals = Object.fromEntries(Object.entries({ bpSystolic: num(f.bpS), bpDiastolic: num(f.bpD), pulse: num(f.pulse), temperatureC: num(f.temp), spo2: num(f.spo2), weightKg: num(f.weight) }).filter(([, v]) => v !== undefined));
      return api(`/opd/appointments/${id}/summary`, { body: { chiefComplaint: f.chiefComplaint, findings: f.findings || undefined, assessment: f.assessment, advice: f.advice, followUpInDays: num(f.followUpInDays), vitals: Object.keys(vitals).length ? vitals : undefined } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['appointment', id] }),
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {([['bpS', 'BP sys'], ['bpD', 'BP dia'], ['pulse', 'Pulse'], ['temp', 'Temp °C'], ['spo2', 'SpO₂ %'], ['weight', 'Weight kg']] as const).map(([k, l]) => <Field key={k} label={l} htmlFor={k}><Input id={k} inputMode="decimal" value={f[k]} onChange={set(k)} /></Field>)}
      </div>
      <Field label="Chief complaint" htmlFor="cc" required><Textarea id="cc" rows={2} value={f.chiefComplaint} onChange={set('chiefComplaint')} /></Field>
      <Field label="Findings" htmlFor="fi"><Textarea id="fi" rows={3} value={f.findings} onChange={set('findings')} /></Field>
      <Field label="Assessment" htmlFor="as" required><Textarea id="as" rows={2} value={f.assessment} onChange={set('assessment')} /></Field>
      <Field label="Advice for the patient" htmlFor="ad" required hint="Written for the patient. Prescriptions are issued separately."><Textarea id="ad" rows={3} value={f.advice} onChange={set('advice')} /></Field>
      <Field label="Follow up in (days)" htmlFor="fu"><Input id="fu" type="number" min={1} max={365} value={f.followUpInDays} onChange={set('followUpInDays')} className="w-32" /></Field>
      {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
      <Button type="submit" variant="accent" loading={save.isPending} disabled={f.chiefComplaint.trim().length < 3 || f.assessment.trim().length < 3 || f.advice.trim().length < 3}>Save summary & complete visit</Button>
    </form>
  );
}

function ReferralForm({ id }: { id: string }) {
  const qc = useQueryClient();
  const [toSpecialty, setTo] = useState('');
  const [urgency, setUrgency] = useState<'ROUTINE' | 'SOON' | 'URGENT'>('ROUTINE');
  const [reason, setReason] = useState('');
  const save = useMutation({ mutationFn: () => api(`/opd/appointments/${id}/referrals`, { body: { toSpecialty, urgency, reason } }), onSuccess: () => { setTo(''); setReason(''); qc.invalidateQueries({ queryKey: ['appointment', id] }); } });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Refer to" htmlFor="rt"><Select id="rt" value={toSpecialty} onChange={(e) => setTo(e.target.value)}><option value="">Specialty</option>{SPECIALTIES.map(([s, l]) => <option key={s} value={s}>{l}</option>)}</Select></Field>
        <Field label="Urgency" htmlFor="ru"><Select id="ru" value={urgency} onChange={(e) => setUrgency(e.target.value as typeof urgency)}><option value="ROUTINE">Routine</option><option value="SOON">Within 2 weeks</option><option value="URGENT">Urgent</option></Select></Field>
      </div>
      <Field label="Reason" htmlFor="rr"><Textarea id="rr" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
      <Button type="submit" variant="secondary" loading={save.isPending} disabled={!toSpecialty || reason.trim().length < 3}><Send className="h-4 w-4" /> Add referral</Button>
    </form>
  );
}

export default function ClinicAppointment({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { org, canOperate } = useOrg();
  const qc = useQueryClient();
  const q = useAppointment(id);
  const start = useMutation({ mutationFn: () => api(`/opd/appointments/${id}/status`, { body: { status: 'IN_CONSULTATION' } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['appointment', id] }) });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  const s = isSummary(a.summary) ? a.summary : null;
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/partner/${org.id}/opd`} className="text-sm text-slate-500 hover:text-navy">← OPD queue</Link>
        <h1 className="mt-2 flex flex-wrap items-center gap-2 text-2xl font-bold text-navy">{a.patient?.name ?? 'Patient'} <AppointmentBadge status={a.status} />{a.usesBenefit && <Badge tone="gold">Member benefit</Badge>}</h1>
        <p className="text-sm text-slate-600">{a.code} · {dayLabel(a.slot.startsAt)} {timeLabel(a.slot.startsAt)} · {a.slot.session.professional.fullName} · {a.department.name}</p>
      </div>
      {a.patient && <Card className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reason for visit (from the patient)</p><p className="mt-1 text-navy">{a.patient.reason}</p></Card>}
      {a.status === 'CHECKED_IN' && canOperate && <Card className="flex flex-wrap items-center justify-between gap-3 p-5"><p className="text-sm text-slate-600">Patient is waiting. Call them in to start the consultation.</p><Button variant="accent" loading={start.isPending} onClick={() => start.mutate()}>Call in</Button></Card>}
      {start.error && <Notice tone="danger">{(start.error as Error).message}</Notice>}
      {a.status === 'IN_CONSULTATION' && (
        a.viewer.treating ? (
          <Card><CardHeader title="Consultation summary" description="Encrypted. Visible to the patient, you and your hospital’s clinical team." /><CardBody><SummaryForm id={id} /></CardBody></Card>
        ) : (
          <Notice tone="info" title="With the doctor"><Lock className="mr-1 inline h-4 w-4" />Only the treating doctor ({a.slot.session.professional.fullName}) can record the clinical summary.</Notice>
        )
      )}
      {s && (
        <Card>
          <CardHeader title={<span className="flex items-center gap-2"><FileText className="h-4 w-4 text-emerald-600" /> Consultation summary</span>} description={`Recorded ${fmtDateTime(s.recordedAt)} by ${s.doctorName}`} />
          <CardBody className="grid gap-4 text-sm sm:grid-cols-2">
            <div><p className="text-xs text-slate-500">Chief complaint</p><p className="text-navy">{s.chiefComplaint}</p></div>
            <div><p className="text-xs text-slate-500">Assessment</p><p className="text-navy">{s.assessment}</p></div>
            {s.findings && <div><p className="text-xs text-slate-500">Findings</p><p className="text-navy">{s.findings}</p></div>}
            <div><p className="text-xs text-slate-500">Advice</p><p className="whitespace-pre-line text-navy">{s.advice}</p></div>
          </CardBody>
        </Card>
      )}
      {a.summary && !s && <Notice tone="warning">Clinical details are restricted to the patient and the hospital’s clinical team.</Notice>}
      {(a.status === 'IN_CONSULTATION' || a.status === 'COMPLETED') && a.viewer.treating && (
        <Card><CardHeader title="Specialist referral" description="The patient sees referrals in their HNW app with a link to find the specialty." /><CardBody><ReferralForm id={id} /></CardBody></Card>
      )}
      {(a.status === 'IN_CONSULTATION' || a.status === 'COMPLETED') && a.viewer.treating && (
        <VisitTestOrders source="opd" visitId={a.id} canOrder={canOrderFromVisit(a.completedAt ? new Date(a.completedAt) : null)} />
      )}
      {a.referrals.length > 0 && (
        <Card><CardHeader title="Referrals" /><CardBody className="space-y-2">{a.referrals.map((r) => <p key={r.id} className="text-sm text-navy"><span className="font-semibold">{r.label}</span> · {r.urgency.toLowerCase()}{r.reason ? ` — ${r.reason}` : ''}</p>)}</CardBody></Card>
      )}
      <Link href={`/partner/${org.id}/opd`} className={buttonClass({ variant: 'ghost', size: 'sm' })}>Back to queue</Link>
    </div>
  );
}

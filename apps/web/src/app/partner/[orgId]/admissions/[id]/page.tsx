'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { BILL_CATEGORIES, BILL_CATEGORY_LABELS, BILL_PAYMENT_METHODS, BILL_PAYMENT_METHOD_LABELS, BILL_TAX_RATES_BPS, PREAUTH_LABELS, PREAUTH_STATUSES, canMovePreauth, type PreauthStatus } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import type { Stay } from '@/lib/stays';
import { BillView, Checklist, DischargeView, StayHeader } from '@/components/stay-ui';
import { useOrg } from '../../org-context';

const rupees = (v: string) => Math.round(Number(v || 0) * 100);
const err = (e: unknown) => (e ? <Notice tone="danger" className="mt-2">{(e as Error).message}</Notice> : null);

function useStayAction(id: string, path: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (body?: unknown) => api(`/admissions/${id}/${path}`, { body: body ?? {} }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['stay', id] }); qc.invalidateQueries({ queryKey: ['admissions'] }); } });
}

function Reply({ s }: { s: Stay }) {
  const accept = useStayAction(s.id, 'accept');
  const decline = useStayAction(s.id, 'decline');
  const [f, setF] = useState({ plannedFor: s.plannedFor.slice(0, 10), instructions: '', estimate: '', reason: '' });
  return (
    <Card>
      <CardHeader title="Reply to the request" description="Accept with a date, an estimate and instructions — or decline with a reason so the member can ask elsewhere." />
      <CardBody className="grid gap-3 sm:grid-cols-2">
        <Field label="Admission date" htmlFor="d"><Input id="d" type="date" value={f.plannedFor} onChange={(e) => setF({ ...f, plannedFor: e.target.value })} /></Field>
        <Field label="Estimate (₹, optional)" htmlFor="e"><Input id="e" type="number" min={0} value={f.estimate} onChange={(e) => setF({ ...f, estimate: e.target.value })} /></Field>
        <Field label="Instructions for the patient" htmlFor="i" className="sm:col-span-2" hint="Fasting, what to bring, where to report."><Textarea id="i" rows={3} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></Field>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button loading={accept.isPending} onClick={() => accept.mutate({ plannedFor: `${f.plannedFor}T09:00:00+05:30`, instructions: f.instructions, estimatePaise: f.estimate ? rupees(f.estimate) : undefined })}>Accept</Button>
        </div>
        {err(accept.error)}
        <div className="flex flex-wrap items-end gap-2 border-t border-navy-50 pt-3 sm:col-span-2">
          <Input aria-label="Reason to decline" placeholder="Reason to decline" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} className="max-w-sm" />
          <Button variant="secondary" loading={decline.isPending} onClick={() => decline.mutate({ reason: f.reason })}>Decline</Button>
        </div>
        {err(decline.error)}
      </CardBody>
    </Card>
  );
}

function Admit({ s }: { s: Stay }) {
  const admit = useStayAction(s.id, 'admit');
  const tick = useStayAction(s.id, 'hospital-checklist');
  const [f, setF] = useState({ ward: '', admittingProfessionalId: '' });
  return (
    <Card>
      <CardHeader title="Admission checklist" description="Doctor and bed are ticked when you admit. Pre-authorisation is ticked when the insurer decides." />
      <CardBody className="space-y-4">
        <Checklist s={s} party="HOSPITAL" busy={tick.isPending} onToggle={(key, done) => tick.mutate({ key, done })} />
        {err(tick.error)}
        <div className="grid gap-3 border-t border-navy-50 pt-4 sm:grid-cols-3">
          <Field label="Ward / bed" htmlFor="w"><Input id="w" placeholder="e.g. Surgical ward, bed 12" value={f.ward} onChange={(e) => setF({ ...f, ward: e.target.value })} /></Field>
          <Field label="Admitting doctor" htmlFor="doc"><Select id="doc" value={f.admittingProfessionalId} onChange={(e) => setF({ ...f, admittingProfessionalId: e.target.value })}><option value="">Choose</option>{s.doctors?.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}</Select></Field>
          <div className="flex items-end"><Button loading={admit.isPending} onClick={() => admit.mutate(f)}>Admit patient</Button></div>
        </div>
        {err(admit.error)}
      </CardBody>
    </Card>
  );
}

function PreauthCard({ s }: { s: Stay }) {
  const m = useStayAction(s.id, 'preauth');
  const cur = (s.insurance.preauth?.status ?? 'NOT_STARTED') as PreauthStatus;
  const options = PREAUTH_STATUSES.filter((p) => canMovePreauth(cur, p));
  const [f, setF] = useState<{ status: PreauthStatus; amount: string; note: string }>({ status: options[0] ?? cur, amount: '', note: '' });
  return (
    <Card>
      <CardHeader title="Cashless pre-authorisation" description={`${s.insurance.insurerName ?? 'Insurer not named'}${s.insurance.policyLast4 ? ` · …${s.insurance.policyLast4}` : ''}`} action={<Badge tone="info">{PREAUTH_LABELS[cur]}</Badge>} />
      <CardBody>
        {options.length ? (
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Insurer’s reply" htmlFor="ps"><Select id="ps" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as PreauthStatus })}>{options.map((o) => <option key={o} value={o}>{PREAUTH_LABELS[o]}</option>)}</Select></Field>
            <Field label="Approved (₹)" htmlFor="pa"><Input id="pa" type="number" min={0} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <Field label="Note" htmlFor="pn"><Input id="pn" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            <div className="flex items-end"><Button size="sm" loading={m.isPending} onClick={() => m.mutate({ status: f.status, approvedPaise: f.amount ? rupees(f.amount) : undefined, note: f.note })}>Record</Button></div>
          </div>
        ) : <p className="text-sm text-slate-600">Pre-authorisation is complete.</p>}
        {err(m.error)}
      </CardBody>
    </Card>
  );
}

function BillDesk({ s }: { s: Stay }) {
  const add = useStayAction(s.id, 'bill/items');
  const pay = useStayAction(s.id, 'bill/payments');
  const fin = useStayAction(s.id, 'bill/finalise');
  const qc = useQueryClient();
  const voidItem = useMutation({ mutationFn: (itemId: string) => api(`/admissions/${s.id}/bill/items/${itemId}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['stay', s.id] }) });
  const [i, setI] = useState({ category: 'ROOM', description: '', quantity: '1', unit: '', taxBps: '0' });
  const [p, setP] = useState({ source: 'PATIENT', method: 'UPI', amount: '', reference: '' });
  const open = !s.bill.finalisedAt;
  return (
    <Card>
      <CardHeader title="Bill" description={open ? 'Add charges as they happen. Finalise after discharge.' : 'Final bill — only payments can be recorded now.'} />
      <CardBody className="space-y-5">
        <BillView bill={s.bill} booking={s.booking} />
        {open && s.bill.items.filter((x) => !x.voided).length > 0 && (
          <details className="text-sm"><summary className="cursor-pointer text-slate-600">Remove a line added by mistake</summary>
            <ul className="mt-2 space-y-1">{s.bill.items.filter((x) => !x.voided).map((x) => <li key={x.id} className="flex items-center justify-between gap-2"><span>{x.description} · {formatINR(x.amountPaise)}</span><Button size="sm" variant="ghost" onClick={() => voidItem.mutate(x.id)}>Remove</Button></li>)}</ul>
          </details>
        )}
        {open && ['ADMITTED', 'DISCHARGED'].includes(s.status) && (
          <div className="grid gap-3 border-t border-navy-50 pt-4 sm:grid-cols-6">
            <Field label="Category" htmlFor="bc"><Select id="bc" value={i.category} onChange={(e) => setI({ ...i, category: e.target.value })}>{BILL_CATEGORIES.map((c) => <option key={c} value={c}>{BILL_CATEGORY_LABELS[c]}</option>)}</Select></Field>
            <Field label="Description" htmlFor="bd" className="sm:col-span-2"><Input id="bd" value={i.description} onChange={(e) => setI({ ...i, description: e.target.value })} /></Field>
            <Field label="Qty" htmlFor="bq"><Input id="bq" type="number" min={1} value={i.quantity} onChange={(e) => setI({ ...i, quantity: e.target.value })} /></Field>
            <Field label="Rate (₹)" htmlFor="bu"><Input id="bu" type="number" min={1} value={i.unit} onChange={(e) => setI({ ...i, unit: e.target.value })} /></Field>
            <Field label="GST" htmlFor="bt"><Select id="bt" value={i.taxBps} onChange={(e) => setI({ ...i, taxBps: e.target.value })}>{BILL_TAX_RATES_BPS.map((t) => <option key={t} value={t}>{t / 100}%</option>)}</Select></Field>
            <div className="sm:col-span-6"><Button size="sm" loading={add.isPending} onClick={() => add.mutate({ category: i.category, description: i.description, quantity: Number(i.quantity), unitPaise: rupees(i.unit), taxBps: Number(i.taxBps) }, { onSuccess: () => setI({ ...i, description: '', unit: '' }) })}>Add charge</Button></div>
            {err(add.error)}
          </div>
        )}
        <div className="grid gap-3 border-t border-navy-50 pt-4 sm:grid-cols-5">
          <Field label="Paid by" htmlFor="pso"><Select id="pso" value={p.source} onChange={(e) => setP({ ...p, source: e.target.value, method: e.target.value === 'INSURER' ? 'INSURER_SETTLEMENT' : 'UPI' })}><option value="PATIENT">Patient</option>{s.paymentMode !== 'SELF_PAY' && <option value="INSURER">Insurer</option>}</Select></Field>
          <Field label="Method" htmlFor="pme"><Select id="pme" value={p.method} onChange={(e) => setP({ ...p, method: e.target.value })}>{BILL_PAYMENT_METHODS.map((m) => <option key={m} value={m}>{BILL_PAYMENT_METHOD_LABELS[m]}</option>)}</Select></Field>
          <Field label="Amount (₹)" htmlFor="pam"><Input id="pam" type="number" min={1} value={p.amount} onChange={(e) => setP({ ...p, amount: e.target.value })} /></Field>
          <Field label="Reference" htmlFor="pre"><Input id="pre" value={p.reference} onChange={(e) => setP({ ...p, reference: e.target.value })} /></Field>
          <div className="flex items-end"><Button size="sm" variant="secondary" loading={pay.isPending} onClick={() => pay.mutate({ source: p.source, method: p.method, amountPaise: rupees(p.amount), reference: p.reference }, { onSuccess: () => setP({ ...p, amount: '', reference: '' }) })}>Record payment</Button></div>
          {err(pay.error)}
        </div>
        {open && s.status === 'DISCHARGED' && <div><Button loading={fin.isPending} onClick={() => fin.mutate(undefined)}>Finalise bill</Button>{err(fin.error)}</div>}
      </CardBody>
    </Card>
  );
}

function DischargeForm({ s }: { s: Stay }) {
  const m = useStayAction(s.id, 'discharge');
  const [f, setF] = useState({ signingProfessionalId: s.admittingDoctor?.id ?? '', admissionDiagnosis: s.patient.reason.slice(0, 200), finalDiagnosis: '', procedures: '', hospitalCourse: '', conditionAtDischarge: 'Stable', followUp: '', instructions: '', warningSigns: '' });
  const [meds, setMeds] = useState([{ name: '', dose: '', frequency: '', days: '5' }]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Card>
      <CardHeader title="Discharge summary" description="Signed by a verified doctor. It goes into the patient’s medical vault and can’t be edited afterwards." />
      <CardBody className="grid gap-3 sm:grid-cols-2">
        <Field label="Signing doctor" htmlFor="sd"><Select id="sd" value={f.signingProfessionalId} onChange={set('signingProfessionalId')}><option value="">Choose</option>{s.doctors?.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}</Select></Field>
        <Field label="Condition at discharge" htmlFor="cd"><Input id="cd" value={f.conditionAtDischarge} onChange={set('conditionAtDischarge')} /></Field>
        <Field label="Diagnosis on admission" htmlFor="ad"><Input id="ad" value={f.admissionDiagnosis} onChange={set('admissionDiagnosis')} /></Field>
        <Field label="Final diagnosis" htmlFor="fd"><Input id="fd" value={f.finalDiagnosis} onChange={set('finalDiagnosis')} /></Field>
        <Field label="Procedures" htmlFor="pr" className="sm:col-span-2"><Input id="pr" value={f.procedures} onChange={set('procedures')} /></Field>
        <Field label="Course in hospital" htmlFor="hc" className="sm:col-span-2"><Textarea id="hc" rows={3} value={f.hospitalCourse} onChange={set('hospitalCourse')} /></Field>
        <div className="space-y-2 sm:col-span-2">
          <p className="text-sm font-medium text-navy">Medicines on discharge</p>
          {meds.map((md, k) => (
            <div key={k} className="grid grid-cols-4 gap-2">
              {(['name', 'dose', 'frequency', 'days'] as const).map((field) => <Input key={field} aria-label={field} placeholder={field === 'days' ? 'Days' : field[0].toUpperCase() + field.slice(1)} value={md[field]} onChange={(e) => setMeds(meds.map((x, j) => (j === k ? { ...x, [field]: e.target.value } : x)))} />)}
            </div>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setMeds([...meds, { name: '', dose: '', frequency: '', days: '5' }])}>Add medicine</Button>
        </div>
        <Field label="Follow-up" htmlFor="fu"><Input id="fu" value={f.followUp} onChange={set('followUp')} /></Field>
        <Field label="Warning signs — come back if" htmlFor="ws"><Input id="ws" value={f.warningSigns} onChange={set('warningSigns')} /></Field>
        <Field label="Instructions at home" htmlFor="ih" className="sm:col-span-2"><Textarea id="ih" rows={2} value={f.instructions} onChange={set('instructions')} /></Field>
        <div className="sm:col-span-2"><Button loading={m.isPending} onClick={() => m.mutate({ ...f, medicines: meds.filter((x) => x.name.trim()).map((x) => ({ ...x, days: Number(x.days) })) })}>Sign and discharge</Button>{err(m.error)}</div>
      </CardBody>
    </Card>
  );
}

export default function AdmissionDetail() {
  const { id } = useParams<{ id: string }>();
  const { org, canOperate } = useOrg();
  const q = useQuery({ queryKey: ['stay', id], queryFn: () => api<Stay>(`/admissions/${id}`) });
  const cancel = useStayAction(id, 'hospital-cancel');
  const [reason, setReason] = useState('');
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data;
  return (
    <div className="space-y-5">
      <nav className="text-sm text-slate-500"><Link href={`/partner/${org.id}/admissions`} className="hover:underline">← Admissions desk</Link></nav>
      <StayHeader s={s} />
      <Card>
        <CardHeader title="Patient" description="Encrypted. Every view is recorded in your patient access log." />
        <CardBody className="grid gap-2 text-sm sm:grid-cols-2">
          <p><span className="text-slate-500">Name:</span> {s.patient.patientName}, {s.patient.patientAge} · {s.patient.patientSex.toLowerCase()}</p>
          {s.patient.guardianName && <p><span className="text-slate-500">Guardian:</span> {s.patient.guardianName}</p>}
          <p className="sm:col-span-2"><span className="text-slate-500">Reason:</span> {s.patient.reason}</p>
        </CardBody>
      </Card>
      {!canOperate && <Notice tone="info">You can view this stay. Ask an operator or admin in your organisation to make changes.</Notice>}
      {canOperate && s.status === 'REQUESTED' && <Reply s={s} />}
      {canOperate && s.status === 'PRE_ADMISSION' && <Admit s={s} />}
      {canOperate && s.paymentMode === 'CASHLESS' && ['PRE_ADMISSION', 'ADMITTED', 'DISCHARGED'].includes(s.status) && <PreauthCard s={s} />}
      {canOperate && ['ADMITTED', 'DISCHARGED', 'CLOSED'].includes(s.status) && <BillDesk s={s} />}
      {canOperate && s.status === 'ADMITTED' && <DischargeForm s={s} />}
      {s.discharge && <Card><CardHeader title="Discharge summary" /><CardBody><DischargeView d={s.discharge} hospital={s.hospital?.displayName ?? ''} patient={s.patient} /></CardBody></Card>}
      {canOperate && s.source === 'ASSISTANCE' && ['REQUESTED', 'PRE_ADMISSION'].includes(s.status) && (
        <Card>
          <CardHeader title="Cancel this stay" description="The member is told the reason." />
          <CardBody className="flex flex-wrap items-end gap-2">
            <Input aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} className="max-w-sm" />
            <Button variant="secondary" loading={cancel.isPending} onClick={() => cancel.mutate({ reason })}>Cancel stay</Button>
            {err(cancel.error)}
          </CardBody>
        </Card>
      )}
    </div>
  );
}

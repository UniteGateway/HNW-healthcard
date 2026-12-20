'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, Field, Input, Notice, Select, Textarea } from '@hnw/ui';
import { PAYMENT_MODES, PAYMENT_MODE_LABELS, type PaymentMode } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import type { Stay } from '@/lib/stays';
import { StayPage } from '@/components/stay-page';
import { Checklist, EmergencyNotice, MyStays } from '@/components/stay-ui';

interface Hospital { id: string; displayName: string; city: string }
interface Policy { id: string; kind: string; status: string; insurerName: string; policyNumber: string; source: string }

function RequestForm() {
  const qc = useQueryClient();
  const hospitals = useQuery({ queryKey: ['hospitals', 'all'], queryFn: () => api<Hospital[]>('/hospitals') });
  const policies = useQuery({ queryKey: ['wealth', 'policies'], queryFn: () => api<Policy[]>('/wealth/policies') });
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const [f, setF] = useState({ hospitalOrgId: '', patientName: '', patientAge: '', patientSex: 'FEMALE', guardianName: '', reason: '', plannedFor: tomorrow, paymentMode: 'SELF_PAY' as PaymentMode, policyId: '', notEmergency: false, consent: false });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const m = useMutation({
    mutationFn: () => api<Stay>('/admissions', { body: { ...f, patientAge: Number(f.patientAge), plannedFor: `${f.plannedFor}T09:00:00+05:30`, policyId: f.paymentMode === 'SELF_PAY' ? '' : f.policyId } }),
    onSuccess: (s) => { qc.invalidateQueries({ queryKey: ['stays'] }); window.location.href = `/hospitals/admission-assistance?id=${s.id}`; },
  });
  const health = policies.data?.filter((p) => p.status === 'ACTIVE' && p.kind === 'HEALTH') ?? [];
  return (
    <Card>
      <CardHeader title="Ask a hospital to plan a stay" description="For planned treatment or surgery your doctor has advised. The hospital replies with a date, an estimate and instructions." />
      <CardBody className="space-y-4">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <Field label="Hospital" htmlFor="h" required className="sm:col-span-2"><Select id="h" value={f.hospitalOrgId} onChange={set('hospitalOrgId')} required><option value="">Choose a hospital</option>{hospitals.data?.map((h) => <option key={h.id} value={h.id}>{h.displayName} — {h.city}</option>)}</Select></Field>
          <Field label="Patient’s name" htmlFor="pn" required><Input id="pn" value={f.patientName} onChange={set('patientName')} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Age" htmlFor="pa" required><Input id="pa" type="number" min={0} max={120} value={f.patientAge} onChange={set('patientAge')} required /></Field>
            <Field label="Sex" htmlFor="ps"><Select id="ps" value={f.patientSex} onChange={set('patientSex')}><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></Select></Field>
          </div>
          {Number(f.patientAge) > 0 && Number(f.patientAge) < 18 && <Field label="Parent or guardian" htmlFor="pg" required><Input id="pg" value={f.guardianName} onChange={set('guardianName')} required /></Field>}
          <Field label="Preferred date" htmlFor="pd" required><Input id="pd" type="date" min={new Date().toISOString().slice(0, 10)} value={f.plannedFor} onChange={set('plannedFor')} required /></Field>
          <Field label="What treatment did the doctor advise?" htmlFor="r" required className="sm:col-span-2" hint="Shared only with this hospital, encrypted."><Textarea id="r" rows={3} value={f.reason} onChange={set('reason')} required /></Field>
          <Field label="How will you pay?" htmlFor="pm" className="sm:col-span-2"><Select id="pm" value={f.paymentMode} onChange={set('paymentMode')}>{PAYMENT_MODES.map((p) => <option key={p} value={p}>{PAYMENT_MODE_LABELS[p]}</option>)}</Select></Field>
          {f.paymentMode !== 'SELF_PAY' && (
            <Field label="Health policy" htmlFor="pol" className="sm:col-span-2" hint={health.length ? undefined : 'No active health policy in your policy vault. You can add the insurer’s details later on the Insurance tab.'}>
              <Select id="pol" value={f.policyId} onChange={set('policyId')}><option value="">Add later</option>{health.map((p) => <option key={p.id} value={p.id}>{p.insurerName} · …{p.policyNumber.slice(-4)}</option>)}</Select>
            </Field>
          )}
          <label className="flex items-start gap-2 text-sm text-navy sm:col-span-2"><input type="checkbox" className="mt-1" checked={f.notEmergency} onChange={(e) => setF({ ...f, notEmergency: e.target.checked })} /> This is a planned stay, not an emergency happening now.</label>
          <label className="flex items-start gap-2 text-sm text-navy sm:col-span-2"><input type="checkbox" className="mt-1" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /> I agree to share the patient’s details with this hospital for planning the admission.</label>
          {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as Error).message}</Notice>}
          <div className="sm:col-span-2"><Button type="submit" loading={m.isPending}>Send request</Button></div>
        </form>
      </CardBody>
    </Card>
  );
}

function Detail({ s }: { s: Stay }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['stay', s.id] });
  const tick = useMutation({ mutationFn: (v: { key: string; done: boolean }) => api(`/admissions/${s.id}/checklist`, { body: v }), onSuccess: refresh });
  const [reason, setReason] = useState('');
  const cancel = useMutation({ mutationFn: () => api(`/admissions/${s.id}/cancel`, { body: { reason } }), onSuccess: () => { refresh(); qc.invalidateQueries({ queryKey: ['stays'] }); } });
  return (
    <div className="space-y-5">
      {s.status === 'REQUESTED' && <Notice tone="info" title="Waiting for the hospital">The hospital will reply with a date, an estimate and what to bring. You’ll get a notification.</Notice>}
      {s.status === 'DECLINED' && <Notice tone="warning" title="The hospital can’t take this stay">{s.declineReason} — you can ask another hospital.</Notice>}
      {s.status === 'CANCELLED' && <Notice tone="info">Cancelled. {s.cancelReason}</Notice>}
      {s.instructions && (
        <Card>
          <CardHeader title="From the hospital" description={`Admission on ${fmtDate(s.plannedFor)}${s.estimatePaise ? ` · estimate ${formatINR(s.estimatePaise)}` : ''}`} />
          <CardBody><p className="whitespace-pre-line text-sm text-navy">{s.instructions}</p>{s.estimatePaise ? <p className="mt-2 text-xs text-slate-500">An estimate, not a final bill. The final amount depends on the treatment actually given.</p> : null}</CardBody>
        </Card>
      )}
      {['REQUESTED', 'PRE_ADMISSION', 'ADMITTED'].includes(s.status) && (
        <Card>
          <CardHeader title="Get ready" description="Tick your items as you finish them. The hospital ticks its own." />
          <CardBody>
            <Checklist s={s} party="MEMBER" busy={tick.isPending} onToggle={(key, done) => tick.mutate({ key, done })} />
            {s.admitBlockers.length > 0 && <p className="mt-3 text-xs text-slate-500">Still with the hospital before admission: {s.admitBlockers.join('; ').toLowerCase()}.</p>}
          </CardBody>
        </Card>
      )}
      {s.admittingDoctor && <p className="text-sm text-slate-600">Doctor in charge: <span className="font-medium text-navy">{s.admittingDoctor.fullName}</span>{s.admittingDoctor.specialty ? ` · ${s.admittingDoctor.specialty.toLowerCase()}` : ''}</p>}
      {s.hospital && <p className="text-sm text-slate-600">Hospital desk: {s.hospital.addressLine}, {s.hospital.city} · <a className="text-orange-600 underline" href={`tel:${s.hospital.contactPhone}`}>{s.hospital.contactPhone}</a></p>}
      {s.source === 'ASSISTANCE' && ['REQUESTED', 'PRE_ADMISSION'].includes(s.status) && (
        <Card>
          <CardHeader title="Cancel this stay" />
          <CardBody className="flex flex-wrap items-end gap-2">
            <Input aria-label="Reason" placeholder="Reason, e.g. surgery postponed" value={reason} onChange={(e) => setReason(e.target.value)} className="max-w-sm" />
            <Button variant="secondary" loading={cancel.isPending} disabled={reason.trim().length < 3} onClick={() => cancel.mutate()}>Cancel stay</Button>
            {cancel.error && <Notice tone="danger" className="w-full">{(cancel.error as Error).message}</Notice>}
          </CardBody>
        </Card>
      )}
      {s.source === 'BED_BOOKING' && s.booking && <p className="text-sm text-slate-600">This stay comes from bed booking <a className="text-orange-600 underline" href={`/marketplace/bookings/${s.booking.id}`}>{s.booking.code}</a>. To cancel, cancel that booking — its refund rules apply.</p>}
    </div>
  );
}

export default function AdmissionAssistancePage() {
  return (
    <StayPage
      title="Admission assistance"
      description="Plan a hospital stay with an HNW hospital, get ready with a checklist and follow the admission."
      page="/hospitals/admission-assistance"
      list={<div className="space-y-6"><EmergencyNotice /><MyStays page="/hospitals/admission-assistance" empty={<></>} /><RequestForm /></div>}
      render={(s) => <Detail s={s} />}
    />
  );
}

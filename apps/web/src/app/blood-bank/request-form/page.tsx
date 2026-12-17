'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, Select } from '@hnw/ui';
import { BLOOD_COMPONENT_LABEL, BLOOD_COMPONENTS, BLOOD_GROUP_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { toLocalInput, fromLocalInput } from '@/lib/format';
import { useBloodDirectory } from '@/lib/blood';
import { BloodSafety, GROUP_ORDER, MemberPage } from '@/components/blood-ui';
import type { Me } from '@/lib/session';

function Form({ me }: { me: Me }) {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const dir = useBloodDirectory();
  const hospitals = me.organizations.filter((o) => o.type === 'HOSPITAL');
  const [f, setF] = useState({
    bloodBankId: sp.get('bank') ?? '', patientName: '', patientAge: '', bloodGroup: sp.get('group') ?? '', component: sp.get('component') ?? 'PRBC', units: '1',
    hospitalName: '', doctorName: '', requisitionRef: '', neededBy: toLocalInput(new Date(Date.now() + 6 * 3600_000)), urgency: 'ROUTINE', contactPhone: '', askDonors: false, onBehalfOfOrgId: '', acknowledged: false,
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const m = useMutation({
    mutationFn: () => api<{ code: string; donorsAlerted: number }>('/blood/requests', { method: 'POST', body: {
      ...f, patientAge: Number(f.patientAge), units: Number(f.units), neededBy: fromLocalInput(f.neededBy), onBehalfOfOrgId: f.onBehalfOfOrgId || undefined,
    } }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['blood'] }); router.push(`/blood-bank/request-tracking?code=${r.code}`); },
  });
  const bank = dir.data?.banks.find((b) => b.id === f.bloodBankId);
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <Card><CardHeader title="Blood centre and what’s needed" /><CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Blood centre" htmlFor="bank" required className="sm:col-span-2"><Select id="bank" value={f.bloodBankId} onChange={set('bloodBankId')} required><option value="">Choose a centre</option>{(dir.data?.banks ?? []).map((b) => <option key={b.id} value={b.id}>{b.name} — {b.city}</option>)}</Select></Field>
          <Field label="Patient’s blood group" htmlFor="grp" required><Select id="grp" value={f.bloodGroup} onChange={set('bloodGroup')} required><option value="">Choose</option>{GROUP_ORDER.map((g) => <option key={g} value={g}>{BLOOD_GROUP_LABEL[g]}</option>)}</Select></Field>
          <Field label="Component" htmlFor="comp" required><Select id="comp" value={f.component} onChange={set('component')}>{BLOOD_COMPONENTS.map((c) => <option key={c} value={c}>{BLOOD_COMPONENT_LABEL[c]}</option>)}</Select></Field>
          <Field label="Units" htmlFor="units" required><Input id="units" type="number" min={1} max={10} value={f.units} onChange={set('units')} required /></Field>
          <Field label="Needed by" htmlFor="nb" required><Input id="nb" type="datetime-local" value={f.neededBy} onChange={set('neededBy')} required /></Field>
          <Field label="Urgency" htmlFor="urg"><Select id="urg" value={f.urgency} onChange={set('urgency')}><option value="ROUTINE">Planned (surgery, transfusion day)</option><option value="URGENT">Urgent (within hours)</option></Select></Field>
          {hospitals.length > 0 && <Field label="Raising for a hospital" htmlFor="hosp" hint="Leave blank if this is a personal request"><Select id="hosp" value={f.onBehalfOfOrgId} onChange={set('onBehalfOfOrgId')}><option value="">Personal request</option>{hospitals.map((h) => <option key={h.id} value={h.id}>{h.displayName}</option>)}</Select></Field>}
        </CardBody></Card>
        <Card><CardHeader title="Patient and doctor" description="Encrypted. Only you and the blood centre can see these details." /><CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Patient’s full name" htmlFor="pn" required><Input id="pn" value={f.patientName} onChange={set('patientName')} required /></Field>
          <Field label="Patient’s age" htmlFor="pa" required><Input id="pa" type="number" min={0} max={120} value={f.patientAge} onChange={set('patientAge')} required /></Field>
          <Field label="Hospital where the patient is admitted" htmlFor="hn" required><Input id="hn" value={f.hospitalName} onChange={set('hospitalName')} required /></Field>
          <Field label="Treating doctor" htmlFor="dn" required><Input id="dn" value={f.doctorName} onChange={set('doctorName')} required /></Field>
          <Field label="Requisition form number" htmlFor="rr" required hint="From the doctor’s signed blood requisition form — bring the form and a sample to the centre"><Input id="rr" value={f.requisitionRef} onChange={set('requisitionRef')} required /></Field>
          <Field label="Your mobile number" htmlFor="ph" required><Input id="ph" inputMode="numeric" value={f.contactPhone} onChange={set('contactPhone')} placeholder="10-digit mobile" required /></Field>
          <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={f.askDonors} onChange={(e) => setF({ ...f, askDonors: e.target.checked })} /> <span>Also ask voluntary donors near the centre. Up to 25 eligible donors with a matching group get an anonymous alert — they never see the patient’s name.</span></label>
        </CardBody></Card>
      </div>
      <aside className="space-y-4">
        <BloodSafety />
        {bank && <Notice title={bank.name}>{bank.open24x7 ? 'Issues blood 24 × 7.' : bank.hours ?? 'Call for hours.'} Processing charge for {BLOOD_COMPONENT_LABEL[f.component as 'PRBC'].toLowerCase()}: {bank.processingChargesPaise[f.component as 'PRBC'] ? `₹${bank.processingChargesPaise[f.component as 'PRBC']! / 100} per unit, paid at the centre` : 'free'}.</Notice>}
        <label className="flex items-start gap-2 rounded-2xl bg-white p-4 text-sm shadow-card ring-1 ring-navy-100/60">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={f.acknowledged} onChange={(e) => setF({ ...f, acknowledged: e.target.checked })} required />
          <span>I understand that a request does not guarantee blood, that the centre cross-matches a sample before issuing, and that in an emergency I should call <strong>112</strong> or <strong>108</strong>.</span>
        </label>
        {m.error && <Notice tone="danger">{m.error instanceof ApiError ? m.error.message : 'Could not send the request'}</Notice>}
        <Button type="submit" variant="accent" className="w-full" disabled={m.isPending || !f.acknowledged}>{m.isPending ? 'Sending…' : 'Send request'}</Button>
      </aside>
    </form>
  );
}

export default function RequestForm() {
  return (
    <MemberPage title="Request blood" description="Send a request to a licensed blood centre for a patient in hospital. The centre reserves matching units and calls you to confirm.">
      <Suspense fallback={<LoadingBlock rows={4} />}><RequireAuth>{(me) => <Form me={me} />}</RequireAuth></Suspense>
    </MemberPage>
  );
}

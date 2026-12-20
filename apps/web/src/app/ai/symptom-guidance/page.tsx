'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, Phone } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Notice, Select, Textarea } from '@hnw/ui';
import { SYMPTOM_AREAS, SYMPTOM_AREA_LABELS, SYMPTOM_RED_FLAGS, specialtyLabel, type CareLevel, type RedFlagKey, type SymptomArea } from '@hnw/validation';
import { api } from '@/lib/api';
import type { TeleDoctor } from '@/lib/tele';
import { AiNote, AiShell } from '@/components/ai-ui';

interface Result { level: CareLevel; levelLabel: string; specialty: string; reasons: string[]; next: string[]; doctors: TeleDoctor[]; disclaimer: string; note: string }
const TONE: Record<CareLevel, 'danger' | 'warning' | 'info' | 'success'> = { EMERGENCY: 'danger', SEE_DOCTOR_TODAY: 'warning', SEE_DOCTOR_SOON: 'info', SELF_CARE: 'success' };

function Inner() {
  const [f, setF] = useState({ redFlags: [] as RedFlagKey[], area: 'FEVER' as SymptomArea, days: 1, severity: 'MILD' as 'MILD' | 'MODERATE' | 'SEVERE', forChild: false, pregnant: false, notes: '' });
  const m = useMutation({ mutationFn: () => api<Result>('/ai/symptom-guidance', { method: 'POST', body: { ...f, notes: f.notes || undefined } }) });
  const r = m.data;
  const toggle = (k: RedFlagKey) => setF({ ...f, redFlags: f.redFlags.includes(k) ? f.redFlags.filter((x) => x !== k) : [...f.redFlags, k] });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Tell us what’s happening" />
        <CardBody>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
            <fieldset className="rounded-2xl bg-red-50 p-4 ring-1 ring-red-100">
              <legend className="px-1 text-sm font-semibold text-red-900">Is any of this happening now?</legend>
              <div className="mt-2 grid gap-2">{SYMPTOM_RED_FLAGS.map((x) => (
                <label key={x.key} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-red-600" checked={f.redFlags.includes(x.key)} onChange={() => toggle(x.key)} /> {x.label}</label>
              ))}</div>
            </fieldset>
            <Field label="Main concern" htmlFor="sg-area"><Select id="sg-area" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value as SymptomArea })}>{SYMPTOM_AREAS.map((a) => <option key={a} value={a}>{SYMPTOM_AREA_LABELS[a]}</option>)}</Select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="For how many days?" htmlFor="sg-days"><Input id="sg-days" type="number" min={0} max={365} value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} /></Field>
              <Field label="How bad is it?" htmlFor="sg-sev"><Select id="sg-sev" value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value as typeof f.severity })}><option value="MILD">Mild</option><option value="MODERATE">Moderate</option><option value="SEVERE">Severe</option></Select></Field>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-orange" checked={f.forChild} onChange={(e) => setF({ ...f, forChild: e.target.checked })} /> This is for a child</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-orange" checked={f.pregnant} onChange={(e) => setF({ ...f, pregnant: e.target.checked })} /> Pregnant</label>
            </div>
            <Field label="Anything else? (optional)" htmlFor="sg-notes"><Textarea id="sg-notes" rows={2} maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
            {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
            <Button type="submit" variant="accent" loading={m.isPending}>Get guidance</Button>
          </form>
        </CardBody>
      </Card>
      <div className="space-y-4">
        {!r ? <AiNote>This helps you decide where to get care and how soon. It never tells you what condition you have. If you are worried, speak to a doctor whatever this says.</AiNote> : (
          <>
            <Notice tone={TONE[r.level]} title={r.levelLabel}>
              <ul className="list-disc space-y-1 pl-5">{r.next.map((n) => <li key={n}>{n}</li>)}</ul>
              <p className="mt-2 text-xs">Why: {r.reasons.join('; ')}.</p>
            </Notice>
            {r.level === 'EMERGENCY' ? (
              <div className="flex flex-wrap gap-2">
                <a href="tel:112" className="inline-flex items-center gap-2 rounded-full bg-red-600 px-5 py-2.5 font-semibold text-white"><Phone className="h-4 w-4" /> Call 112</a>
                <a href="tel:108" className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 font-semibold text-red-700 ring-1 ring-red-200"><AlertTriangle className="h-4 w-4" /> Ambulance 108</a>
              </div>
            ) : (
              <Card><CardHeader title={`Doctors you could speak to (${specialtyLabel(r.specialty)})`} /><CardBody>
                {!r.doctors.length ? <p className="text-sm text-slate-600">No doctor in this specialty is online right now. <Link className="font-medium underline" href={`/hospitals?specialty=${r.specialty}`}>Book an OPD visit</Link> or <Link className="font-medium underline" href="/telemedicine/available-doctors">see all online doctors</Link>.</p> : (
                  <ul className="space-y-2">{r.doctors.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl border border-navy-50 p-3 text-sm">
                      <span><span className="font-semibold text-navy">{d.name}</span> · {d.org.displayName}<br /><span className="text-xs text-slate-500">{d.yearsExperience} yrs · ★ {d.ratingAvg.toFixed(1)}</span></span>
                      <span className="flex items-center gap-2"><Badge tone={d.status === 'ONLINE' ? 'success' : 'neutral'}>{d.status === 'ONLINE' ? 'Online' : 'Scheduled'}</Badge><Link href={`/telemedicine/doctors/${d.id}`} className="font-medium text-orange-700 underline">Consult</Link></span>
                    </li>))}</ul>
                )}
              </CardBody></Card>
            )}
            <p className="text-xs text-slate-500">{r.note} {r.disclaimer}</p>
          </>
        )}
      </div>
    </div>
  );
}

export default function SymptomGuidancePage() {
  return <AiShell title="Symptom guidance" description="Answer a few questions to see where to get care and how soon. Warning signs always go straight to emergency help."><Inner /></AiShell>;
}

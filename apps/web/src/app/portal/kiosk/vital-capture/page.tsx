'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Activity, Droplet, HeartPulse, Ruler, Scale, Thermometer, Wind } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, cn } from '@hnw/ui';
import { MEASUREMENT_DEVICE, MEASUREMENT_LABELS, MEASUREMENT_TYPES, SCREENING_NOTE, type MeasurementType } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago } from '@/lib/format';
import { FlagBadge, KioskHeader, LiveKioskGate, NoSession, ReadingList, UrgentBanner, useCurrentSession } from '@/components/kiosk-ui';
import { LinkButton } from '@/components/link-button';

const ICON: Record<MeasurementType, typeof Activity> = { BLOOD_PRESSURE: HeartPulse, SPO2: Wind, GLUCOSE: Droplet, TEMPERATURE: Thermometer, WEIGHT: Scale, HEIGHT: Ruler };
const FIELDS: Record<MeasurementType, Array<[string, string, string]>> = {
  BLOOD_PRESSURE: [['systolic', 'Systolic', 'mmHg'], ['diastolic', 'Diastolic', 'mmHg'], ['pulse', 'Pulse', 'beats/min']],
  SPO2: [['spo2', 'SpO₂', '%'], ['pulse', 'Pulse', 'beats/min']],
  GLUCOSE: [['mgdl', 'Blood sugar', 'mg/dL']],
  TEMPERATURE: [['celsius', 'Temperature', '°C']],
  WEIGHT: [['kg', 'Weight', 'kg']],
  HEIGHT: [['cm', 'Height', 'cm']],
};
const TIPS: Record<MeasurementType, string> = {
  BLOOD_PRESSURE: 'Seated, back supported, arm at heart level, after 5 minutes’ rest. No talking during the reading.',
  SPO2: 'Warm hands, no nail polish on that finger. Wait for the number to settle.',
  GLUCOSE: 'Fresh strip, clean dry finger, discard the first drop. Ask when they last ate.',
  TEMPERATURE: 'Forehead dry, 3–5 cm away. Wait 15 minutes if they’ve just come in from the sun.',
  WEIGHT: 'Shoes and heavy items off. Scale on a flat floor.',
  HEIGHT: 'Shoes off, heels against the board, looking straight ahead.',
};

function Capture() {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const { id, session, loading } = useCurrentSession(sp);
  const [type, setType] = useState<MeasurementType>('BLOOD_PRESSURE');
  const [vals, setVals] = useState<Record<string, string>>({});
  const [fasting, setFasting] = useState<boolean | null>(null);
  const [device, setDevice] = useState('');
  const [last, setLast] = useState<{ flag: 'NORMAL' | 'ATTENTION' | 'URGENT'; label: string; display: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['kiosk'] });
  const measure = useMutation({
    mutationFn: (deviceId: string) => {
      const values: Record<string, unknown> = { type };
      for (const [k] of FIELDS[type]) values[k] = vals[k];
      if (type === 'GLUCOSE') values.fasting = fasting;
      return api<{ flag: 'NORMAL' | 'ATTENTION' | 'URGENT'; label: string; display: string }>(`/kiosk/sessions/${id}/measurements`, { body: { deviceId, values } });
    },
    onSuccess: (r) => { setLast(r); setVals({}); setFasting(null); refresh(); },
  });
  const remove = useMutation({ mutationFn: (mid: string) => api(`/kiosk/sessions/${id}/measurements/${mid}`, { method: 'DELETE' }), onSuccess: refresh });
  const cancel = useMutation({ mutationFn: () => api(`/kiosk/sessions/${id}/cancel`, { method: 'POST' }), onSuccess: () => { refresh(); router.push('/portal/kiosk/operator-overview'); } });

  if (loading) return <LoadingBlock rows={6} />;
  if (!id) return <NoSession />;
  if (session.error) return <ErrorState error={session.error} />;
  const s = session.data!;
  if (s.status !== 'OPEN') return <NoSession text="This visit is closed. Scan the card again to start a new one." />;
  const ofType = s.devices.filter((d) => d.type === MEASUREMENT_DEVICE[type]);
  const ready = ofType.filter((d) => !d.problems.length);
  const chosen = ready.find((d) => d.id === device) ?? ready[0];
  const filled = FIELDS[type].every(([k]) => (vals[k] ?? '').trim() !== '') && (type !== 'GLUCOSE' || fasting !== null);
  const urgent = s.readings.some((r) => r.flag === 'URGENT');
  const pick = (t: MeasurementType) => { setType(t); setVals({}); setFasting(null); setDevice(''); setLast(null); measure.reset(); };

  return (
    <div className="space-y-6">
      {urgent && <UrgentBanner />}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-navy-900 px-5 py-4 text-white">
        <div><p className="text-xs text-white/60">Visit {s.code} · started {ago(s.startedAt)}</p><p className="text-lg font-semibold">{s.holder}</p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" loading={cancel.isPending} onClick={() => { if (confirm('Cancel this visit? Readings taken so far will be discarded.')) cancel.mutate(); }}>Cancel visit</Button>
          <LinkButton href={`/portal/kiosk/measurement-result?session=${s.id}`} variant="accent" size="sm">Review results ({s.readings.length})</LinkButton>
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title="Take a reading" description={SCREENING_NOTE} />
          <CardBody className="space-y-5">
            <div role="tablist" aria-label="Measurement" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {MEASUREMENT_TYPES.map((t) => {
                const Icon = ICON[t];
                const done = s.readings.some((r) => r.type === t);
                return (
                  <button key={t} role="tab" aria-selected={type === t} type="button" onClick={() => pick(t)} className={cn('flex items-center gap-2 rounded-2xl px-3 py-3 text-left text-sm font-medium ring-1 transition', type === t ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-navy-100 hover:bg-navy-50')}>
                    <Icon className={cn('h-4 w-4 shrink-0', type === t ? 'text-orange-300' : 'text-orange-600')} /> <span className="min-w-0 flex-1">{MEASUREMENT_LABELS[t]}</span>{done && <span className="text-xs opacity-70">✓</span>}
                  </button>
                );
              })}
            </div>
            <p className="rounded-2xl bg-soft px-4 py-3 text-sm text-slate-700">{TIPS[type]}</p>
            {!ready.length ? (
              <Notice tone="warning" title="No device ready for this reading">
                {ofType.length ? ofType.map((d) => `${d.make} ${d.model} (${d.serialNumber}): ${d.problems.join(', ').toLowerCase()}`).join('; ') : 'No device of this type is registered at this kiosk.'}{' '}
                <LinkButton href="/portal/kiosk/device-check" size="sm" variant="secondary" className="mt-2">Go to device check</LinkButton>
              </Notice>
            ) : (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (chosen && filled) measure.mutate(chosen.id); }}>
                {ready.length > 1 && (
                  <Field label="Device" htmlFor="dev"><select id="dev" value={chosen?.id} onChange={(e) => setDevice(e.target.value)} className="block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-sm ring-1 ring-inset ring-navy-100">{ready.map((d) => <option key={d.id} value={d.id}>{d.make} {d.model} · {d.serialNumber}</option>)}</select></Field>
                )}
                {ready.length === 1 && <p className="text-xs text-slate-500">Device: {chosen!.make} {chosen!.model} · {chosen!.serialNumber} — passed today’s check</p>}
                <div className="grid gap-3 sm:grid-cols-3">
                  {FIELDS[type].map(([k, label, unit]) => (
                    <Field key={k} label={`${label} (${unit})`} htmlFor={`v-${k}`}><Input id={`v-${k}`} inputMode="decimal" value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} className="text-lg tabular-nums" /></Field>
                  ))}
                </div>
                {type === 'GLUCOSE' && (
                  <fieldset className="flex flex-wrap gap-4 text-sm"><legend className="mb-1 text-sm font-medium text-navy">Has the member eaten in the last 8 hours?</legend>
                    <label className="flex items-center gap-2"><input type="radio" name="fasting" checked={fasting === true} onChange={() => setFasting(true)} /> No — fasting</label>
                    <label className="flex items-center gap-2"><input type="radio" name="fasting" checked={fasting === false} onChange={() => setFasting(false)} /> Yes — not fasting</label>
                  </fieldset>
                )}
                {measure.error && <p role="alert" className="text-sm text-red-700">{measure.error instanceof ApiError ? measure.error.message : 'Could not save the reading'}</p>}
                <Button type="submit" variant="accent" disabled={!filled} loading={measure.isPending}>Save reading</Button>
              </form>
            )}
            {last && (
              <div aria-live="polite" className={cn('flex items-center justify-between gap-3 rounded-2xl px-4 py-3', last.flag === 'URGENT' ? 'bg-red-50' : last.flag === 'ATTENTION' ? 'bg-amber-50' : 'bg-emerald-50')}>
                <span className="text-sm"><span className="font-semibold text-navy">Saved: {last.display}</span> — {last.label}</span><FlagBadge flag={last.flag} />
              </div>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="This visit" description="Remove a reading only if it was mis-measured, then measure again." />
          <CardBody><ReadingList readings={s.readings} bmi={s.bmi} onRemove={(mid) => remove.mutate(mid)} /></CardBody>
          {s.readings.length > 0 && <CardBody className="border-t border-navy-50"><LinkButton href={`/portal/kiosk/measurement-result?session=${s.id}`} variant="primary" className="w-full">Review results with the member</LinkButton></CardBody>}
        </Card>
      </div>
    </div>
  );
}

export default function VitalCapture() {
  return (
    <div>
      <KioskHeader title="Vital capture" description="Readings are taken only on devices that passed today’s check and are within calibration." />
      <LiveKioskGate><Suspense fallback={<LoadingBlock rows={6} />}><Capture /></Suspense></LiveKioskGate>
    </div>
  );
}

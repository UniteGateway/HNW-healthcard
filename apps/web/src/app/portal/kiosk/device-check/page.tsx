'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CheckCircle2, Plus, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Textarea } from '@hnw/ui';
import { KIOSK_DEVICE_LABELS, KIOSK_DEVICE_TYPES, type KioskDeviceType } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago, fmtDate } from '@/lib/format';
import { KioskHeader, useKiosk, type Device } from '@/components/kiosk-ui';

interface Devices { kiosks: Array<{ id: string; name: string; code: string; status: string }>; devices: Device[] }
const errText = (e: unknown, f: string) => (e instanceof ApiError ? e.message : f);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function CheckModal({ device, onClose }: { device: Device; onClose: () => void }) {
  const qc = useQueryClient();
  const [result, setResult] = useState<'PASS' | 'FAIL'>('PASS');
  const [note, setNote] = useState('');
  const m = useMutation({ mutationFn: () => api(`/kiosk-devices/${device.id}/checks`, { body: { result, note: note || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['kiosk'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title={`Daily check · ${KIOSK_DEVICE_LABELS[device.type as KioskDeviceType]}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={result === 'FAIL' ? 'danger' : 'accent'} loading={m.isPending} disabled={result === 'FAIL' && note.trim().length < 5} onClick={() => m.mutate()}>Save check</Button></>}>
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">{device.make} {device.model} · serial {device.serialNumber}. Test it on yourself or the reference kit, as in the maker’s guide. A device must pass today’s check before it can be used.</p>
        <fieldset className="flex gap-4"><legend className="sr-only">Result</legend>
          <label className="flex items-center gap-2"><input type="radio" name="res" checked={result === 'PASS'} onChange={() => setResult('PASS')} /> Works correctly</label>
          <label className="flex items-center gap-2"><input type="radio" name="res" checked={result === 'FAIL'} onChange={() => setResult('FAIL')} /> Problem found</label>
        </fieldset>
        <Field label={result === 'FAIL' ? 'What’s wrong' : 'Note (optional)'} htmlFor="cn"><Textarea id="cn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        {m.error && <p role="alert" className="text-red-700">{errText(m.error, 'Could not save')}</p>}
      </div>
    </Modal>
  );
}

function CalibrationModal({ device, onClose }: { device: Device; onClose: () => void }) {
  const qc = useQueryClient();
  const [at, setAt] = useState(isoDay(new Date()));
  const [due, setDue] = useState(isoDay(new Date(Date.now() + 365 * 86_400_000)));
  const [ref, setRef] = useState('');
  const m = useMutation({ mutationFn: () => api(`/kiosk-devices/${device.id}/calibration`, { method: 'PUT', body: { calibratedAt: at, calibrationDueAt: due, certificateRef: ref } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['kiosk'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title="Record calibration" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" loading={m.isPending} disabled={ref.trim().length < 3} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Calibrated on" htmlFor="ca"><Input id="ca" type="date" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
        <Field label="Next due" htmlFor="cd"><Input id="cd" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Certificate number" htmlFor="cr" hint="From the accredited lab’s certificate. Keep the paper copy at the kiosk."><Input id="cr" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} /></Field></div>
        {m.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{errText(m.error, 'Could not save')}</p>}
      </div>
    </Modal>
  );
}

function AddDeviceModal({ kioskId, onClose }: { kioskId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ type: 'BP_MONITOR', make: '', model: '', serialNumber: '', calibratedAt: isoDay(new Date()), calibrationDueAt: isoDay(new Date(Date.now() + 365 * 86_400_000)), certificateRef: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const m = useMutation({ mutationFn: () => api(`/kiosks/${kioskId}/devices`, { body: f }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['kiosk'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title="Register a device" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" loading={m.isPending} disabled={!f.make || !f.model || f.serialNumber.length < 3 || f.certificateRef.length < 3} onClick={() => m.mutate()}>Register</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Device" htmlFor="dt"><Select id="dt" value={f.type} onChange={set('type')}>{KIOSK_DEVICE_TYPES.map((t) => <option key={t} value={t}>{KIOSK_DEVICE_LABELS[t]}</option>)}</Select></Field></div>
        <Field label="Make" htmlFor="dm"><Input id="dm" value={f.make} onChange={set('make')} /></Field>
        <Field label="Model" htmlFor="dmo"><Input id="dmo" value={f.model} onChange={set('model')} /></Field>
        <Field label="Serial number" htmlFor="ds"><Input id="ds" value={f.serialNumber} onChange={set('serialNumber')} /></Field>
        <Field label="Calibration certificate" htmlFor="dc"><Input id="dc" value={f.certificateRef} onChange={set('certificateRef')} /></Field>
        <Field label="Calibrated on" htmlFor="dca"><Input id="dca" type="date" value={f.calibratedAt} onChange={set('calibratedAt')} /></Field>
        <Field label="Next due" htmlFor="dcd"><Input id="dcd" type="date" value={f.calibrationDueAt} onChange={set('calibrationDueAt')} /></Field>
        {m.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{errText(m.error, 'Could not register')}</p>}
      </div>
    </Modal>
  );
}

function DeviceRow({ d, canAdmin, onCheck, onCalibrate }: { d: Device; canAdmin: boolean; onCheck: () => void; onCalibrate: () => void }) {
  const qc = useQueryClient();
  const toggle = useMutation({ mutationFn: (status: string) => api(`/kiosk-devices/${d.id}`, { method: 'PATCH', body: { status } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['kiosk'] }) });
  const ready = !d.problems.length;
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-navy">
          {ready ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden /> : <XCircle className="h-4 w-4 text-red-600" aria-hidden />}
          {KIOSK_DEVICE_LABELS[d.type as KioskDeviceType]}
          {ready ? <Badge tone="success">Ready</Badge> : <Badge tone="danger">Not ready</Badge>}
          {d.status === 'OUT_OF_SERVICE' && <Badge tone="neutral">Out of service</Badge>}
        </p>
        <p className="text-xs text-slate-500">{d.make} {d.model} · {d.serialNumber} · calibration {d.calibrationDays < 0 ? <span className="font-semibold text-red-700">overdue since {fmtDate(d.calibrationDueAt)}</span> : d.calibrationDays <= 14 ? <span className="font-semibold text-amber-700">due in {d.calibrationDays} days</span> : `due ${fmtDate(d.calibrationDueAt)}`} · last check {d.lastCheck ? `${d.lastCheck.result === 'PASS' ? 'passed' : 'failed'} ${ago(d.lastCheck.checkedAt)}` : 'never'}</p>
        {!!d.problems.length && <p className="mt-1 text-xs text-red-700">{d.problems.join(' · ')}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {d.status === 'ACTIVE' && <Button size="sm" variant="secondary" onClick={onCheck}>Daily check</Button>}
        {canAdmin && <Button size="sm" variant="ghost" onClick={onCalibrate}>Calibration</Button>}
        {canAdmin && <Button size="sm" variant="ghost" loading={toggle.isPending} onClick={() => toggle.mutate(d.status === 'ACTIVE' ? 'OUT_OF_SERVICE' : 'ACTIVE')}>{d.status === 'ACTIVE' ? 'Take out of service' : 'Return to service'}</Button>}
      </div>
      {toggle.error && <p role="alert" className="text-xs text-red-700">{errText(toggle.error, 'Could not change')}</p>}
    </li>
  );
}

export default function DeviceCheck() {
  const { org, canAdmin, kiosk } = useKiosk();
  const q = useQuery({ queryKey: ['kiosk', org.id, 'devices'], queryFn: () => api<Devices>(`/orgs/${org.id}/kiosk/devices`) });
  const [checking, setChecking] = useState<Device | null>(null);
  const [calibrating, setCalibrating] = useState<Device | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const body = () => {
    if (q.isLoading) return <LoadingBlock rows={6} />;
    if (q.error) return <ErrorState error={q.error} />;
    const { kiosks, devices } = q.data!;
    if (!kiosks.length) return <EmptyState icon={<BadgeCheck className="h-8 w-8" />} title="No kiosks yet" description="Add a kiosk on the overview page, then register its devices here." />;
    const ordered = [...kiosks].sort((a, b) => (a.id === kiosk?.id ? -1 : b.id === kiosk?.id ? 1 : 0));
    return ordered.map((k) => {
      const ds = devices.filter((d) => d.kioskId === k.id);
      const ready = ds.filter((d) => !d.problems.length).length;
      return (
        <Card key={k.id}>
          <CardHeader title={k.name.replace(' (Sample)', '')} description={`${k.code} · ${ready} of ${ds.length} devices ready`} action={canAdmin ? <Button size="sm" variant="secondary" onClick={() => setAdding(k.id)}><Plus className="h-4 w-4" /> Device</Button> : undefined} />
          <CardBody>{ds.length ? <ul className="divide-y divide-navy-50">{ds.map((d) => <DeviceRow key={d.id} d={d} canAdmin={canAdmin} onCheck={() => setChecking(d)} onCalibrate={() => setCalibrating(d)} />)}</ul> : <p className="text-sm text-slate-500">No devices registered.</p>}</CardBody>
        </Card>
      );
    });
  };
  return (
    <div>
      <KioskHeader title="Device check" description="Check each device every morning before screening. Only devices that pass today’s check and are in calibration can take readings." />
      <div className="space-y-6">
        <Notice tone="info" title="Why this matters">A wrong reading can cause false alarm or false reassurance. Readings can’t be saved from a device that hasn’t passed today’s check, is out of calibration or is out of service.</Notice>
        {body()}
      </div>
      {checking && <CheckModal device={checking} onClose={() => setChecking(null)} />}
      {calibrating && <CalibrationModal device={calibrating} onClose={() => setCalibrating(null)} />}
      {adding && <AddDeviceModal kioskId={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

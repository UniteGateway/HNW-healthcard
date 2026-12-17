'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select } from '@hnw/ui';
import { APPOINTMENT_STATUS_LABEL, BLOOD_COMPONENT_LABEL, type BloodAppointmentStatus, type BloodComponent, type BloodGroup } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtTime } from '@/lib/format';
import { GroupChip, useBb } from '@/components/blood-ui';

interface Appt { id: string; code: string; startsAt: string; kind: string; status: BloodAppointmentStatus; donor: { code: string; name: string; bloodGroup: BloodGroup | null }; drive: string | null; request: string | null; isDemo: boolean }
const TONE: Record<BloodAppointmentStatus, 'info' | 'success' | 'warning' | 'neutral' | 'danger'> = { BOOKED: 'info', DONATED: 'success', DEFERRED: 'warning', NO_SHOW: 'danger', CANCELLED: 'neutral' };
const istDay = (t: number) => new Date(t + 5.5 * 3600_000).toISOString().slice(0, 10);
const WB: BloodComponent[] = ['PRBC', 'FFP', 'PLATELETS'];

export default function Calendar() {
  const { org, canOperate } = useBb();
  const qc = useQueryClient();
  const [from, setFrom] = useState(istDay(Date.now()));
  const q = useQuery({ queryKey: ['bb', org.id, 'calendar', from], queryFn: () => api<{ appointments: Appt[] }>(`/blood-bank/${org.id}/calendar?from=${from}&days=7`) });
  const [sel, setSel] = useState<Appt | null>(null);
  const [f, setF] = useState({ outcome: 'DONATED', bagNumber: '', volumeMl: '450', components: WB as string[], deferDays: '', deferReason: '' });
  const rec = useMutation({
    mutationFn: () => api(`/blood-bank/${org.id}/appointments/${sel!.id}/record`, { method: 'POST', body: f.outcome === 'DONATED' ? { outcome: 'DONATED', bagNumber: f.bagNumber, volumeMl: Number(f.volumeMl), components: sel!.kind === 'APHERESIS' ? ['PLATELETS'] : f.components } : f.outcome === 'DEFERRED' ? { outcome: 'DEFERRED', deferDays: Number(f.deferDays), deferReason: f.deferReason || undefined } : { outcome: 'NO_SHOW' } }),
    onSuccess: () => { setSel(null); qc.invalidateQueries({ queryKey: ['bb', org.id] }); },
  });
  const shift = (d: number) => setFrom(istDay(new Date(`${from}T12:00:00+05:30`).getTime() + d * 86400_000));
  const days = Array.from({ length: 7 }, (_, i) => istDay(new Date(`${from}T12:00:00+05:30`).getTime() + i * 86400_000));
  const byDay = (d: string) => (q.data?.appointments ?? []).filter((a) => istDay(new Date(a.startsAt).getTime()) === d);
  const open = (a: Appt) => { setSel(a); setF({ outcome: 'DONATED', bagNumber: '', volumeMl: a.kind === 'APHERESIS' ? '350' : '450', components: WB, deferDays: '', deferReason: '' }); rec.reset(); };
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold text-navy">Donor calendar</h1><p className="text-sm text-slate-600">Bookings at your centre and your drives. Record each donor’s outcome after collection.</p></div>
        <div className="flex items-center gap-2"><Button size="sm" variant="secondary" aria-label="Previous week" onClick={() => shift(-7)}><ChevronLeft className="h-4 w-4" /></Button><Input type="date" aria-label="Week starting" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" /><Button size="sm" variant="secondary" aria-label="Next week" onClick={() => shift(7)}><ChevronRight className="h-4 w-4" /></Button></div>
      </header>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.appointments.length ? <EmptyState icon={<CalendarDays className="h-8 w-8" />} title="No donors booked this week" /> : (
        <div className="space-y-4">
          {days.map((d) => {
            const list = byDay(d);
            if (!list.length) return null;
            return (
              <Card key={d}><CardBody className="space-y-2">
                <h2 className="text-sm font-semibold text-navy">{fmtDate(`${d}T12:00:00+05:30`)} <span className="font-normal text-slate-500">· {list.length} donor{list.length === 1 ? '' : 's'}</span></h2>
                <ul className="divide-y divide-navy-50">
                  {list.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
                      <span className="w-14 font-semibold tabular-nums text-navy">{fmtTime(a.startsAt)}</span>
                      <GroupChip group={a.donor.bloodGroup} size="sm" />
                      <span className="min-w-0 flex-1"><span className="block font-medium">{a.donor.name}{a.isDemo && <Badge tone="gold" className="ml-2">Sample</Badge>}</span><span className="block text-xs text-slate-500">{a.donor.code} · {a.kind === 'APHERESIS' ? 'Platelets' : 'Whole blood'}{a.drive ? ` · ${a.drive}` : ''}{a.request ? ` · for ${a.request}` : ''}</span></span>
                      <Badge tone={TONE[a.status]}>{APPOINTMENT_STATUS_LABEL[a.status]}</Badge>
                      {canOperate && a.status === 'BOOKED' && <Button size="sm" variant="accent" onClick={() => open(a)}>Record</Button>}
                    </li>
                  ))}
                </ul>
              </CardBody></Card>
            );
          })}
        </div>
      )}
      <Modal open={!!sel} onClose={() => setSel(null)} title={`Record ${sel?.donor.name ?? ''}`} footer={<><Button variant="secondary" onClick={() => setSel(null)}>Close</Button><Button variant="accent" disabled={rec.isPending} onClick={() => rec.mutate()}>Save outcome</Button></>}>
        {sel && (
          <div className="space-y-3">
            <Field label="Outcome" htmlFor="oc"><Select id="oc" value={f.outcome} onChange={(e) => setF({ ...f, outcome: e.target.value })}><option value="DONATED">Donated</option><option value="DEFERRED">Deferred after check</option><option value="NO_SHOW">Did not come</option></Select></Field>
            {f.outcome === 'DONATED' && (<>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Bag number" htmlFor="bn"><Input id="bn" value={f.bagNumber} onChange={(e) => setF({ ...f, bagNumber: e.target.value.toUpperCase() })} placeholder="e.g. PL26-1042" /></Field>
                <Field label="Volume" htmlFor="vm"><Select id="vm" value={f.volumeMl} onChange={(e) => setF({ ...f, volumeMl: e.target.value })}><option value="350">350 ml</option><option value="450">450 ml</option></Select></Field>
              </div>
              {sel.kind !== 'APHERESIS' && (
                <fieldset><legend className="mb-1 text-sm font-medium text-navy">Components prepared</legend><div className="flex flex-wrap gap-3">
                  {(['WHOLE_BLOOD', 'PRBC', 'FFP', 'PLATELETS', 'CRYO'] as BloodComponent[]).map((c) => <label key={c} className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" checked={f.components.includes(c)} onChange={(e) => setF({ ...f, components: e.target.checked ? [...f.components, c] : f.components.filter((x) => x !== c) })} /> {BLOOD_COMPONENT_LABEL[c]}</label>)}
                </div></fieldset>
              )}
              <p className="text-xs text-slate-500">Units go into quarantine and become available only after you record clear test results.</p>
            </>)}
            {f.outcome === 'DEFERRED' && (<div className="grid grid-cols-2 gap-3">
              <Field label="Defer for (days)" htmlFor="dd" hint="3650 or more = permanent"><Input id="dd" type="number" min={1} max={3650} value={f.deferDays} onChange={(e) => setF({ ...f, deferDays: e.target.value })} /></Field>
              <Field label="Reason (private)" htmlFor="dr"><Select id="dr" value={f.deferReason} onChange={(e) => setF({ ...f, deferReason: e.target.value })}><option value="">Choose</option>{['Low haemoglobin', 'High blood pressure', 'Low blood pressure', 'Pulse out of range', 'Recent illness', 'Medication', 'Other'].map((r) => <option key={r}>{r}</option>)}</Select></Field>
            </div>)}
            {rec.error && <Notice tone="danger">{rec.error instanceof ApiError ? rec.error.message : 'Could not save'}</Notice>}
          </div>
        )}
      </Modal>
    </div>
  );
}

'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Gift } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, Notice, PageHeader, Select } from '@hnw/ui';
import { LAB_SLOT_KINDS, LAB_SLOT_LABEL, labSlotsCreateSchema, type LabSlotKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { useOrg } from '../../org-context';
import { LabTabs } from '../lab-tabs';
import { istToday } from '../lab-data';

export default function LabSlots() {
  const { org, canAdmin } = useOrg();
  const qc = useQueryClient();
  const tomorrow = new Date(Date.now() + 330 * 60_000 + 86_400_000).toISOString().slice(0, 10);
  const [f, setF] = useState({ kind: 'LAB_VISIT' as LabSlotKind, date: tomorrow, startTime: '08:00', endTime: '12:00', slotMinutes: '30', capacity: '4', memberFree: '1' });
  const [err, setErr] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () => {
      const v = labSlotsCreateSchema.safeParse(f);
      if (!v.success) throw new Error(v.error.issues.map((i) => i.message).join('; '));
      return api<{ created: number; skipped: number }>(`/orgs/${org.id}/lab/slots`, { method: 'POST', body: v.data });
    },
    onSuccess: () => { setErr(null); qc.invalidateQueries({ queryKey: ['lab', org.id] }); },
    onError: (e: Error) => setErr(e.message),
  });
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  const count = Math.max(0, Math.floor((toMin(f.endTime) - toMin(f.startTime)) / Math.max(10, Number(f.slotMinutes) || 30)));
  return (
    <div>
      <PageHeader eyebrow="Laboratory" title="Free slot allocation" description="Open booking slots and decide how many places in each are kept for members using their free-test benefit." />
      <LabTabs orgId={org.id} />
      {!canAdmin && <Notice tone="info" title="View only" className="mb-4">Only lab administrators can open slots.</Notice>}
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader title="Open slots" description="Times are India time. Existing slots at the same time are skipped." />
          <CardBody className="grid gap-3 sm:grid-cols-2">
            <Field label="Visit type" htmlFor="k"><Select id="k" value={f.kind} onChange={(e) => set('kind', e.target.value)}>{LAB_SLOT_KINDS.map((k) => <option key={k} value={k}>{LAB_SLOT_LABEL[k]}</option>)}</Select></Field>
            <Field label="Date" htmlFor="d"><Input id="d" type="date" min={istToday()} value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
            <Field label="From" htmlFor="s"><Input id="s" type="time" value={f.startTime} onChange={(e) => set('startTime', e.target.value)} /></Field>
            <Field label="To" htmlFor="e"><Input id="e" type="time" value={f.endTime} onChange={(e) => set('endTime', e.target.value)} /></Field>
            <Field label="Each slot (minutes)" htmlFor="m"><Select id="m" value={f.slotMinutes} onChange={(e) => set('slotMinutes', e.target.value)}>{['15', '20', '30', '45', '60'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
            <Field label="Places per slot" htmlFor="c"><Input id="c" inputMode="numeric" value={f.capacity} onChange={(e) => set('capacity', e.target.value)} /></Field>
            <Field label="Of which kept for member benefit" htmlFor="fr" hint="Only members with an active free-test benefit at your lab can use these."><Input id="fr" inputMode="numeric" value={f.memberFree} onChange={(e) => set('memberFree', e.target.value)} /></Field>
            {err && <Notice tone="danger" title="Not saved" className="sm:col-span-2">{err}</Notice>}
            {m.data && <Notice tone="success" title="Slots opened" className="sm:col-span-2">{m.data.created} opened{m.data.skipped ? `, ${m.data.skipped} already existed` : ''}.</Notice>}
            <div className="sm:col-span-2"><Button disabled={!canAdmin || m.isPending} onClick={() => m.mutate()}><CalendarPlus className="h-4 w-4" /> Open {count} slot{count === 1 ? '' : 's'}</Button></div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="How member places work" />
          <CardBody className="space-y-2 text-sm text-slate-600">
            <p><Gift className="mr-1 inline h-4 w-4 text-gold-600" />Free places are used only by members whose plan includes a free test with your lab under an active agreement.</p>
            <p>Other members and paying customers use the remaining places.</p>
            <p>Cancelling a slot cancels its bookings, refunds payments and returns benefits.</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return (h || 0) * 60 + (m || 0); };

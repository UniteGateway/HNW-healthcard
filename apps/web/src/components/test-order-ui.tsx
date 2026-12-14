'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Plus, ScanLine, Trash2 } from 'lucide-react';
import { IMAGING_MODALITIES, LAB_CATEGORIES, LAB_CATEGORY_LABEL, TEST_URGENCIES, TEST_URGENCY_LABEL, testOrderSchema } from '@hnw/validation';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Notice, Select, Textarea, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import type { TestOrder } from '@/app/portal/doctor/console-data';

const STATUS_TONE = { ISSUED: 'success', CANCELLED: 'danger', EXPIRED: 'neutral' } as const;
const STATUS_LABEL = { ISSUED: 'Valid', CANCELLED: 'Cancelled', EXPIRED: 'Expired' } as const;

export function TestOrderCard({ order: o, showPatient, bookHref }: { order: TestOrder; showPatient?: boolean; bookHref?: string }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-mono text-sm font-semibold text-navy">{o.code}</p>
          <p className="text-xs text-slate-500">{showPatient ? `${o.patientName} · ` : ''}Issued {fmtDate(o.issuedAt)} · valid until {fmtDate(o.validUntil)}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
          {o.urgency === 'SOON' && <Badge tone="orange">{TEST_URGENCY_LABEL.SOON}</Badge>}
          {o.imaging && <Badge tone="info"><ScanLine className="mr-0.5 inline h-3 w-3" aria-hidden />Includes a scan</Badge>}
          {o.isDemo && <Badge tone="neutral">Sample</Badge>}
        </div>
      </div>
      <ul className="space-y-1 text-sm">
        {o.items.map((i) => <li key={i.name} className="flex items-center gap-2"><FlaskConical className="h-3.5 w-3.5 shrink-0 text-orange" aria-hidden />{i.name}<span className="text-xs text-slate-500">{i.modality ?? LAB_CATEGORY_LABEL[i.category as keyof typeof LAB_CATEGORY_LABEL] ?? i.category}</span></li>)}
      </ul>
      {o.clinicalReason && <p className="text-xs text-slate-600"><span className="font-semibold">Clinical reason:</span> {o.clinicalReason}</p>}
      {o.instructions && <p className="text-xs text-slate-600"><span className="font-semibold">Instructions:</span> {o.instructions}</p>}
      {o.doctor && !showPatient && <p className="text-xs text-slate-500">Ordered by {o.doctor.name}{o.doctor.specialty ? `, ${o.doctor.specialty}` : ''}{o.org ? ` · ${o.org.displayName}` : ''}{o.doctor.registrationNumber ? ` · Reg. ${o.doctor.registrationNumber}` : ''}</p>}
      {o.status === 'CANCELLED' && o.cancelReason && <p className="text-xs text-red-700">Cancelled: {o.cancelReason}</p>}
      {bookHref && o.status === 'ISSUED' && <Link href={bookHref} className="inline-flex rounded-xl bg-orange px-3 py-2 text-sm font-semibold text-white hover:bg-orange-600">Find a lab and book</Link>}
    </div>
  );
}

type Item = { name: string; category: string; modality: string };
const blank = (): Item => ({ name: '', category: 'PATHOLOGY', modality: '' });

/** The doctor's "Order tests" panel on a consultation or OPD visit. */
export function VisitTestOrders({ source, visitId, canOrder }: { source: 'tele' | 'opd'; visitId: string; canOrder: boolean }) {
  const qc = useQueryClient();
  const key = ['doctor', 'visit-orders', source, visitId];
  const q = useQuery({ queryKey: key, queryFn: () => api<TestOrder[]>(`/doctor/visits/${source}/${visitId}/test-orders`) });
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([blank()]);
  const [reason, setReason] = useState('');
  const [urgency, setUrgency] = useState<'ROUTINE' | 'SOON'>('ROUTINE');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState<string | null>(null);
  const body = () => ({ items: items.filter((i) => i.name.trim()).map((i) => ({ name: i.name, category: i.category, modality: i.category === 'IMAGING' && i.modality ? i.modality : null })), clinicalReason: reason, urgency, instructions });
  const issue = useMutation({
    mutationFn: () => api<TestOrder>(`/doctor/visits/${source}/${visitId}/test-orders`, { body: body() }),
    onSuccess: () => { setOpen(false); setItems([blank()]); setReason(''); setInstructions(''); qc.invalidateQueries({ queryKey: ['doctor'] }); },
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = testOrderSchema.safeParse(body());
    if (!r.success) { setError(r.error.issues[0].message); return; }
    setError(null);
    issue.mutate();
  };
  const imaging = items.some((i) => i.category === 'IMAGING');
  const setItem = (n: number, k: keyof Item, v: string) => setItems((xs) => xs.map((x, i) => (i === n ? { ...x, [k]: v } : x)));
  return (
    <Card>
      <CardHeader title="Test orders" description="The patient books these at any lab they choose. HNW never names or suggests a lab for you." />
      <CardBody className="space-y-4">
        {q.data && q.data.length > 0 && <div className="space-y-4 divide-y divide-slate-100">{q.data.map((o) => <div key={o.id} className="pt-4 first:pt-0"><TestOrderCard order={o} showPatient /></div>)}</div>}
        {q.data && q.data.length === 0 && !open && <p className="text-sm text-slate-500">No tests ordered for this visit.</p>}
        {!canOrder && <p className="text-xs text-slate-500">Tests can be ordered once the patient has been seen, and up to 7 days afterwards.</p>}
        {canOrder && !open && <Button variant="secondary" onClick={() => setOpen(true)}><FlaskConical className="h-4 w-4" aria-hidden />Order tests</Button>}
        {open && (
          <form className="space-y-4 rounded-2xl bg-soft p-4" onSubmit={submit} noValidate>
            {items.map((it, n) => (
              <div key={n} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-xl bg-white p-3 ring-1 ring-navy-100/60">
                <Field label={`Test ${n + 1}`} htmlFor={`to-name-${n}`} className="col-span-3"><Input id={`to-name-${n}`} value={it.name} onChange={(e) => setItem(n, 'name', e.target.value)} placeholder="e.g. HbA1c" maxLength={120} /></Field>
                <Field label="Type" htmlFor={`to-cat-${n}`}><Select id={`to-cat-${n}`} value={it.category} onChange={(e) => setItem(n, 'category', e.target.value)}>{LAB_CATEGORIES.map((c) => <option key={c} value={c}>{LAB_CATEGORY_LABEL[c]}</option>)}</Select></Field>
                <Field label="Scan" htmlFor={`to-mod-${n}`}><Select id={`to-mod-${n}`} value={it.modality} disabled={it.category !== 'IMAGING'} onChange={(e) => setItem(n, 'modality', e.target.value)}><option value="">—</option>{IMAGING_MODALITIES.map((m) => <option key={m} value={m}>{m}</option>)}</Select></Field>
                <Button type="button" variant="ghost" aria-label={`Remove test ${n + 1}`} disabled={items.length === 1} onClick={() => setItems((xs) => xs.filter((_, i) => i !== n))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            {items.length < 10 && <Button type="button" size="sm" variant="ghost" onClick={() => setItems((xs) => [...xs, blank()])}><Plus className="h-4 w-4" aria-hidden />Add another test</Button>}
            <Field label="Clinical reason" htmlFor="to-reason" required={imaging} hint={imaging ? 'Required for scans. The lab sees it.' : 'Optional. The lab sees it.'}><Textarea id="to-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="How soon" htmlFor="to-urg"><Select id="to-urg" value={urgency} onChange={(e) => setUrgency(e.target.value as 'ROUTINE' | 'SOON')}>{TEST_URGENCIES.map((u) => <option key={u} value={u}>{TEST_URGENCY_LABEL[u]}</option>)}</Select></Field>
              <Field label="Instructions for the patient" htmlFor="to-ins" hint="Optional, e.g. fasting"><Input id="to-ins" maxLength={300} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field>
            </div>
            {(error || issue.error) && <Notice tone="danger">{error ?? (issue.error as Error).message}</Notice>}
            <div className={cn('flex flex-wrap justify-end gap-2')}><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="accent" loading={issue.isPending}>Issue order</Button></div>
          </form>
        )}
      </CardBody>
    </Card>
  );
}

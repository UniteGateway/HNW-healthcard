'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import type { MedicineHit, Refill } from '@/lib/pharmacy';
import { PharmacyShell } from '@/components/pharmacy-ui';
import Link from 'next/link';

function AddForm() {
  const qc = useQueryClient();
  const pre = useSearchParams().get('medicine') ?? '';
  const [term, setTerm] = useState('');
  const [medicineId, setMedicineId] = useState(pre);
  const [everyDays, setEveryDays] = useState(30);
  const pre1 = useQuery({ queryKey: ['pharmacy', 'medicine', pre, ''], queryFn: () => api<MedicineHit>(`/pharmacy/medicines/${pre}`), enabled: !!pre });
  const res = useQuery({ queryKey: ['pharmacy', 'medicines', { q: term }], queryFn: () => api<{ items: MedicineHit[] }>(`/pharmacy/medicines?q=${encodeURIComponent(term)}`), enabled: term.length >= 2 });
  const add = useMutation({ mutationFn: () => api('/pharmacy/refills', { body: { medicineId, everyDays } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['pharmacy', 'refills'] }); setMedicineId(''); setTerm(''); } });
  const options = [...(pre1.data ? [pre1.data] : []), ...(res.data?.items ?? []).filter((m) => m.id !== pre)];
  return (
    <Card>
      <CardHeader title="Add a reminder" description="We’ll remind you in the app when it’s time to reorder." />
      <CardBody className="grid gap-4 sm:grid-cols-[1fr_1fr_160px_auto] sm:items-end">
        <Field label="Find medicine" htmlFor="fm"><Input id="fm" placeholder="Type 2+ letters" value={term} onChange={(e) => setTerm(e.target.value)} /></Field>
        <Field label="Medicine" htmlFor="sm"><Select id="sm" value={medicineId} onChange={(e) => setMedicineId(e.target.value)}><option value="">Choose…</option>{options.map((m) => <option key={m.id} value={m.id}>{m.name} {m.strength} · {m.packSize}</option>)}</Select></Field>
        <Field label="Every" htmlFor="ed"><Select id="ed" value={everyDays} onChange={(e) => setEveryDays(Number(e.target.value))}>{[7, 10, 15, 30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} days</option>)}</Select></Field>
        <Button variant="accent" disabled={!medicineId} loading={add.isPending} onClick={() => add.mutate()}>Add</Button>
        {add.error && <Notice tone="danger" className="sm:col-span-4">{(add.error as Error).message}</Notice>}
      </CardBody>
    </Card>
  );
}

function List() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pharmacy', 'refills'], queryFn: () => api<Refill[]>('/pharmacy/refills') });
  const upd = useMutation({ mutationFn: ({ id, action }: { id: string; action: string }) => api(`/pharmacy/refills/${id}`, { method: 'PATCH', body: { action } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['pharmacy', 'refills'] }) });
  const del = useMutation({ mutationFn: (id: string) => api(`/pharmacy/refills/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['pharmacy', 'refills'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState icon={<BellRing className="h-8 w-8" />} title="No reminders" description="Add medicines you take regularly, like blood-pressure or diabetes tablets." />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {q.data!.map((r) => (
        <div key={r.id} className={`rounded-3xl p-5 shadow-card ring-1 ${r.due ? 'bg-orange-50 ring-orange-200' : 'bg-white ring-navy-100/60'}`}>
          <div className="flex items-start justify-between gap-2">
            <div><Link href={`/pharmacy/product-details?id=${r.medicine.id}`} className="font-semibold text-navy hover:underline">{r.medicine.name} {r.medicine.strength}</Link><p className="text-sm text-slate-600">Every {r.everyDays} days · {r.active ? (r.due ? 'Due now' : `next ${fmtDate(r.nextDueAt)}`) : 'Paused'}</p></div>
            {r.due ? <Badge tone="orange">Time to refill</Badge> : !r.active ? <Badge tone="neutral">Paused</Badge> : null}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {r.due && <Link href={`/pharmacy/product-details?id=${r.medicine.id}`} className="inline-flex items-center rounded-full bg-orange px-3 py-1.5 text-sm font-semibold text-white">Reorder</Link>}
            {r.active && <Button size="sm" variant="secondary" onClick={() => upd.mutate({ id: r.id, action: 'refilled' })}><RotateCcw className="h-4 w-4" /> I’ve refilled</Button>}
            <Button size="sm" variant="ghost" onClick={() => upd.mutate({ id: r.id, action: r.active ? 'pause' : 'resume' })}>{r.active ? <><Pause className="h-4 w-4" /> Pause</> : <><Play className="h-4 w-4" /> Resume</>}</Button>
            <Button size="sm" variant="ghost" aria-label={`Delete reminder for ${r.medicine.name}`} onClick={() => del.mutate(r.id)}><Trash2 className="h-4 w-4" /></Button>
          </div>
        </div>
      ))}
    </div>
  );
}
export default function RefillReminder() {
  return (
    <PharmacyShell title="Refill reminders" description="A reminder, not medical advice. Keep taking your medicines as your doctor told you.">
      <RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={3} />}><div className="space-y-6"><AddForm /><List /></div></Suspense>}</RequireAuth>
    </PharmacyShell>
  );
}

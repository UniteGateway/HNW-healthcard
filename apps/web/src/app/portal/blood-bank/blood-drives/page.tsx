'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Plus } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtTime, fromLocalInput } from '@/lib/format';
import { useBb } from '@/components/blood-ui';

interface Drive { id: string; title: string; venue: string; city: string; organiser: string | null; startsAt: string; endsAt: string; capacity: number; status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'COMPLETED'; campApprovalRef: string; booked: number; donations: number; isDemo: boolean }
const TONE = { DRAFT: 'neutral', PUBLISHED: 'success', CANCELLED: 'danger', COMPLETED: 'info' } as const;
const LABEL = { DRAFT: 'Draft', PUBLISHED: 'Published', CANCELLED: 'Cancelled', COMPLETED: 'Completed' } as const;

export default function Drives() {
  const { org, canAdmin } = useBb();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['bb', org.id, 'drives'], queryFn: () => api<Drive[]>(`/blood-bank/${org.id}/drives`) });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', venue: '', city: org.city, organiser: '', startsAt: '', endsAt: '', capacity: '60', campApprovalRef: '' });
  const create = useMutation({ mutationFn: () => api(`/blood-bank/${org.id}/drives`, { method: 'POST', body: { ...f, organiser: f.organiser || undefined, startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt), capacity: Number(f.capacity) } }), onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ['bb', org.id, 'drives'] }); } });
  const status = useMutation({ mutationFn: ({ id, s }: { id: string; s: string }) => api(`/blood-bank/${org.id}/drives/${id}/status`, { method: 'POST', body: { status: s } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bb', org.id] }) });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold text-navy">Blood drives</h1><p className="text-sm text-slate-600">Plan camps with offices, colleges and communities. Published drives appear to donors and accept bookings.</p></div>
        {canAdmin && <Button variant="accent" onClick={() => { setOpen(true); create.reset(); }}><Plus className="h-4 w-4" /> New drive</Button>}
      </header>
      {status.error && <Notice tone="danger">{status.error instanceof ApiError ? status.error.message : 'Could not update'}</Notice>}
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<Megaphone className="h-8 w-8" />} title="No drives yet" description="Create your first blood drive." /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {q.data!.map((d) => {
            const future = new Date(d.endsAt) > new Date();
            return (
              <Card key={d.id}><CardBody className="space-y-2">
                <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-navy">{d.title}</h2><Badge tone={TONE[d.status]}>{LABEL[d.status]}</Badge>{d.isDemo && <Badge tone="gold">Sample</Badge>}</div>
                <p className="text-sm text-slate-600">{fmtDate(d.startsAt)}, {fmtTime(d.startsAt)}–{fmtTime(d.endsAt)} · {d.venue}, {d.city}</p>
                <p className="text-xs text-slate-500">{d.organiser ? `With ${d.organiser} · ` : ''}Camp approval {d.campApprovalRef}</p>
                <div className="flex items-center gap-3 text-sm"><span className="h-2 flex-1 overflow-hidden rounded-full bg-rose-100"><span className="block h-full rounded-full bg-rose-600" style={{ width: `${Math.min(100, (d.booked / d.capacity) * 100)}%` }} /></span><span className="tabular-nums text-slate-600">{d.booked}/{d.capacity} booked · {d.donations} donated</span></div>
                {canAdmin && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {d.status === 'DRAFT' && future && <Button size="sm" variant="accent" disabled={status.isPending} onClick={() => status.mutate({ id: d.id, s: 'PUBLISHED' })}>Publish</Button>}
                    {d.status === 'PUBLISHED' && !future && <Button size="sm" variant="secondary" disabled={status.isPending} onClick={() => status.mutate({ id: d.id, s: 'COMPLETED' })}>Mark completed</Button>}
                    {(d.status === 'DRAFT' || (d.status === 'PUBLISHED' && future)) && <Button size="sm" variant="ghost" disabled={status.isPending} onClick={() => { if (confirm(d.booked ? `Cancel this drive? ${d.booked} booked donors will be told.` : 'Cancel this drive?')) status.mutate({ id: d.id, s: 'CANCELLED' }); }}>Cancel</Button>}
                  </div>
                )}
              </CardBody></Card>
            );
          })}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New blood drive" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button variant="accent" disabled={create.isPending} onClick={() => create.mutate()}>Save as draft</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title" htmlFor="t" className="sm:col-span-2"><Input id="t" value={f.title} onChange={set('title')} placeholder="e.g. Hinjewadi IT Park Blood Drive" /></Field>
          <Field label="Venue" htmlFor="v"><Input id="v" value={f.venue} onChange={set('venue')} /></Field>
          <Field label="City" htmlFor="c"><Input id="c" value={f.city} onChange={set('city')} /></Field>
          <Field label="Starts" htmlFor="s"><Input id="s" type="datetime-local" value={f.startsAt} onChange={set('startsAt')} /></Field>
          <Field label="Ends" htmlFor="e"><Input id="e" type="datetime-local" value={f.endsAt} onChange={set('endsAt')} /></Field>
          <Field label="Places" htmlFor="cp"><Input id="cp" type="number" min={5} max={1000} value={f.capacity} onChange={set('capacity')} /></Field>
          <Field label="Organising partner (optional)" htmlFor="o"><Input id="o" value={f.organiser} onChange={set('organiser')} /></Field>
          <Field label="Camp approval reference" htmlFor="ar" hint="From your State Blood Transfusion Council" className="sm:col-span-2"><Input id="ar" value={f.campApprovalRef} onChange={set('campApprovalRef')} /></Field>
          {create.error && <Notice tone="danger" className="sm:col-span-2">{create.error instanceof ApiError ? create.error.message : 'Could not create'}</Notice>}
        </div>
      </Modal>
    </div>
  );
}

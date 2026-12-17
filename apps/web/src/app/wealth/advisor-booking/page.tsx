'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, UserRound } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { PartnerLine, STATUS_TONE, WealthPage, inr, useProducts, type Product } from '@/components/wealth-ui';

interface Booking { id: string; code: string; status: string; preferredDate: string; preferredSlot: string; scheduledAt: string | null; note: string | null; topic: string; product: Product | null }
const SLOT = { MORNING: 'Morning', AFTERNOON: 'Afternoon', EVENING: 'Evening' } as const;

function BookForm({ advisers }: { advisers: Product[] }) {
  const qc = useQueryClient();
  const pre = useSearchParams().get('code');
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const [f, setF] = useState({ code: pre && advisers.some((a) => a.code === pre) ? pre : advisers[0]?.code ?? '', topic: '', preferredDate: tomorrow, preferredSlot: 'MORNING', consent: false });
  const p = advisers.find((a) => a.code === f.code);
  const m = useMutation({ mutationFn: () => api<{ code: string }>('/wealth/advisor-bookings', { method: 'POST', body: { productId: p!.id, topic: f.topic, preferredDate: f.preferredDate, preferredSlot: f.preferredSlot, consent: f.consent } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }) });
  if (m.isSuccess) return <Notice tone="success" title={`Request ${m.data.code} sent`}>The adviser will confirm a time. You pay their fee to them directly.</Notice>;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Adviser and session" htmlFor="ad"><Select id="ad" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })}>{advisers.map((a) => <option key={a.code} value={a.code}>{a.name} — {a.partner.name}</option>)}</Select></Field>
      {p && <p className="text-sm text-slate-600">{p.details.sessionMinutes} minutes · fee {inr(p.details.sessionFeePaise)} · <PartnerLine p={p.partner} className="inline" /></p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Preferred date" htmlFor="pd"><Input id="pd" type="date" min={tomorrow} value={f.preferredDate} onChange={(e) => setF({ ...f, preferredDate: e.target.value })} /></Field>
        <Field label="Time of day" htmlFor="ps"><Select id="ps" value={f.preferredSlot} onChange={(e) => setF({ ...f, preferredSlot: e.target.value })}>{Object.entries(SLOT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      </div>
      <Field label="What would you like help with?" htmlFor="tp"><Textarea id="tp" rows={3} maxLength={300} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} placeholder="e.g. Planning for my child’s education and our health cover" /></Field>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /> I agree to share my name, contact details and this topic with the adviser.</label>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending} disabled={!f.consent || !p}>Request session</Button>
    </form>
  );
}

function Body() {
  const qc = useQueryClient();
  const adv = useProducts({ category: 'ADVISORY' });
  const bk = useQuery({ queryKey: ['wealth', 'bookings'], queryFn: () => api<Booking[]>('/wealth/advisor-bookings') });
  const cancel = useMutation({ mutationFn: (id: string) => api(`/wealth/advisor-bookings/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }) });
  if (adv.isLoading || bk.isLoading) return <LoadingBlock rows={4} />;
  if (adv.error || bk.error) return <ErrorState error={adv.error ?? bk.error} />;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <Card><CardHeader title="Book a session" description="Fee-only advice from SEBI-registered investment advisers. They don’t earn commission on products." /><CardBody>
        {adv.data!.length ? <BookForm advisers={adv.data!} /> : <EmptyState icon={<UserRound className="h-8 w-8" />} title="No advisers yet" description="No SEBI-registered adviser offers sessions on HNW yet." />}
      </CardBody></Card>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-navy">Your sessions</h2>
        {!bk.data!.length ? <p className="text-sm text-slate-500">No sessions booked.</p> : bk.data!.map((b) => (
          <Card key={b.id}><CardBody className="space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-xs text-slate-500">{b.code}</span><Badge tone={STATUS_TONE[b.status]}>{b.status === 'REQUESTED' ? 'Waiting for adviser' : b.status.charAt(0) + b.status.slice(1).toLowerCase()}</Badge></div>
            <p className="font-semibold text-navy">{b.product?.name}</p><p className="text-slate-600">{b.product?.partner.name}</p>
            <p className="flex items-center gap-1.5 text-slate-600"><CalendarClock className="h-4 w-4" /> {b.scheduledAt ? fmtDateTime(b.scheduledAt) : `${fmtDate(b.preferredDate)}, ${SLOT[b.preferredSlot as keyof typeof SLOT]?.toLowerCase()}`}</p>
            <p className="text-slate-600">“{b.topic}”</p>
            {b.note && <p className="rounded-xl bg-soft p-2 text-slate-700">{b.note}</p>}
            {['REQUESTED', 'CONFIRMED'].includes(b.status) && <Button size="sm" variant="ghost" onClick={() => cancel.mutate(b.id)}>Cancel</Button>}
          </CardBody></Card>
        ))}
      </div>
    </div>
  );
}

export default function AdvisorBooking() {
  return <WealthPage title="Talk to an adviser" description="Independent, fee-only financial planning."><Suspense fallback={<LoadingBlock rows={4} />}><Body /></Suspense></WealthPage>;
}

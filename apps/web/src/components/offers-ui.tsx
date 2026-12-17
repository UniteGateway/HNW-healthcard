'use client';
import Image from 'next/image';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Textarea } from '@hnw/ui';
import { OFFER_KIND_LABEL, type OfferKind } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useData } from '@/components/wellness-ui';

interface Offer { id: string; kind: OfferKind; title: string; partner: string; city: string; summary: string; priceFrom: number | null; perks: string[]; image: string | null; isDemo: boolean; interested: string | null }

function Interest({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ travelMonth: '', guests: '2', note: '', ok: false });
  const m = useMutation({ mutationFn: () => api(`/wellness/offers/${offer.id}/interest`, { method: 'POST', body: { travelMonth: f.travelMonth || undefined, guests: Number(f.guests), note: f.note || undefined, contactConsent: f.ok } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['well'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title="Register interest" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" disabled={!f.ok} loading={m.isPending} onClick={() => m.mutate()}>Send</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">{offer.title}. This is a sample offer — nothing is booked or charged. We’ll contact you if a real partner offer becomes available.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Month" htmlFor="mo"><Input id="mo" type="month" value={f.travelMonth} onChange={(e) => setF({ ...f, travelMonth: e.target.value })} /></Field>
          <Field label="Guests" htmlFor="g"><Input id="g" type="number" min={1} max={10} value={f.guests} onChange={(e) => setF({ ...f, guests: e.target.value })} /></Field>
        </div>
        <Field label="Anything else? (optional)" htmlFor="n"><Textarea id="n" rows={2} maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <label className="flex gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.ok} onChange={(e) => setF({ ...f, ok: e.target.checked })} /> HNW may contact me about this offer.</label>
        {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      </div>
    </Modal>
  );
}

export function OfferList({ kinds }: { kinds: OfferKind[] }) {
  const qc = useQueryClient();
  const q = useData<Offer[]>(`/wellness/offers?kind=${kinds.join(',')}`);
  const [pick, setPick] = useState<Offer | null>(null);
  const withdraw = useMutation({ mutationFn: (id: string) => api(`/wellness/offers/${id}/interest`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState title="No offers yet" description="Partner offers will appear here once agreements are signed." />;
  return (
    <>
      <Notice tone="info" title="Sample offers">These listings are illustrative. No travel or hotel partner agreements are live yet, so they can’t be booked — you can register interest.</Notice>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {q.data!.map((o) => (
          <Card key={o.id} className="overflow-hidden">
            <div className="relative h-40 bg-soft">{o.image && <Image src={o.image} alt="" fill sizes="(min-width:1024px) 33vw, 100vw" className="object-cover" />}<span className="absolute left-3 top-3"><Badge tone="neutral">Sample — not bookable</Badge></span></div>
            <CardBody className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{OFFER_KIND_LABEL[o.kind]}</p>
              <h2 className="font-semibold text-navy">{o.title}</h2>
              <p className="flex items-center gap-1 text-sm text-slate-500"><MapPin className="h-3.5 w-3.5" />{o.city} · {o.partner}</p>
              <p className="text-sm text-slate-600">{o.summary}</p>
              <ul className="list-disc pl-5 text-xs text-slate-500">{o.perks.map((p) => <li key={p}>{p}</li>)}</ul>
              {o.priceFrom && <p className="text-sm text-slate-700">Illustrative price from <span className="font-semibold">{formatINR(o.priceFrom * 100)}</span></p>}
              {o.interested ? <div className="flex items-center gap-2"><Badge tone="success">Interest registered</Badge><button className="text-xs text-slate-500 underline" onClick={() => withdraw.mutate(o.id)}>Withdraw</button></div> : <Button size="sm" variant="accent" onClick={() => setPick(o)}>Register interest</Button>}
            </CardBody>
          </Card>
        ))}
      </div>
      {pick && <Interest offer={pick} onClose={() => setPick(null)} />}
    </>
  );
}

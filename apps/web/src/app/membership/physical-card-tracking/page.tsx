'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Package, Printer, RotateCcw, ShieldAlert, Truck, X } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, LoadingBlock, Notice, PageHeader, buttonClass, cn } from '@hnw/ui';
import { CARD_DELIVERY_LABEL, formatINR } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, fmtDateTime, humanize } from '@/lib/format';
import type { Deliveries, Delivery } from '@/lib/member';

const STEPS = ['REQUESTED', 'PRINTED', 'DISPATCHED', 'DELIVERED'] as const;
const ICON = { REQUESTED: Package, PRINTED: Printer, DISPATCHED: Truck, DELIVERED: Check } as const;
const label = (s: string) => CARD_DELIVERY_LABEL[s as keyof typeof CARD_DELIVERY_LABEL] ?? humanize(s);

function Tracker({ d }: { d: Delivery }) {
  const qc = useQueryClient();
  const cancel = useMutation({ mutationFn: () => api(`/me/card-deliveries/${d.id}/cancel`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }) });
  const idx = STEPS.indexOf(d.status as (typeof STEPS)[number]);
  const off = d.status === 'CANCELLED' || d.status === 'RETURNED';
  return (
    <Card>
      <CardHeader title={<span>{d.kind === 'FIRST' ? 'Printed card' : 'Replacement card'} <span className="font-mono text-sm text-slate-500">{d.code}</span></span>} action={<Badge tone={d.status === 'DELIVERED' ? 'success' : off ? 'danger' : 'info'}>{label(d.status)}</Badge>} />
      <CardBody className="space-y-5">
        {!off && (
          <ol className="grid grid-cols-4 gap-2" aria-label="Delivery progress">
            {STEPS.map((s, i) => { const I = ICON[s]; const done = i <= idx; return (
              <li key={s} className="flex flex-col items-center text-center" aria-current={i === idx ? 'step' : undefined}>
                <span className={cn('grid h-10 w-10 place-items-center rounded-full', done ? 'bg-orange text-white' : 'bg-navy-50 text-slate-400')}><I className="h-5 w-5" /></span>
                <span className={cn('mt-2 text-xs font-medium', done ? 'text-navy' : 'text-slate-400')}>{label(s)}</span>
              </li>
            ); })}
          </ol>
        )}
        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div><p className="text-xs uppercase tracking-wide text-slate-500">Delivering to</p><p className="text-navy">{d.address ? `${d.address.label}: ${d.address.line1}${d.address.line2 ? `, ${d.address.line2}` : ''}` : ''}</p><p className="text-slate-600">{d.city} {d.pincode}</p></div>
          <div><p className="text-xs uppercase tracking-wide text-slate-500">Courier</p><p className="text-navy">{d.courier === 'sandbox' ? 'Test courier (not live)' : d.courier}{d.trackingNumber ? ` · ${d.trackingNumber}` : ''}</p>{d.feePaise > 0 && <p className="text-slate-600">Fee {formatINR(d.feePaise)}</p>}{d.reason && <p className="text-slate-600">Reason: {humanize(d.reason)}</p>}</div>
        </div>
        <ul className="space-y-1 border-t border-navy-50 pt-3 text-xs text-slate-500">{[...d.events].reverse().map((e, i) => <li key={i}><span className="font-medium text-slate-700">{label(e.status)}</span> · {fmtDateTime(e.at)}{e.note ? ` · ${e.note}` : ''}</li>)}</ul>
        {d.status === 'REQUESTED' && <Button variant="ghost" size="sm" loading={cancel.isPending} onClick={() => cancel.mutate()}><X className="h-4 w-4" /> Cancel request</Button>}
        {cancel.error && <Notice tone="danger">{(cancel.error as Error).message}</Notice>}
      </CardBody>
    </Card>
  );
}

function Inner() {
  const q = useQuery({ queryKey: ['deliveries'], queryFn: () => api<Deliveries>('/me/card-deliveries') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const d = q.data!;
  return (
    <div className="space-y-4">
      <Notice tone="warning">Test mode: no courier is connected yet. Status changes are made by an HNW administrator.</Notice>
      {!d.deliveries.length ? <EmptyState icon={<Truck />} title="No printed card requested" description={d.membership ? 'Your digital card works everywhere. Request a printed card if you would like one.' : 'Choose a plan first.'} action={d.canRequestFirst ? <Link href="/auth/physical-card-delivery" className={buttonClass({ variant: 'accent' })}>Request a printed card</Link> : undefined} /> : d.deliveries.map((x) => <Tracker key={x.id} d={x} />)}
      {d.canReplace && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <ShieldAlert className="h-5 w-5 text-orange" />
          <p className="flex-1 text-sm text-slate-600">Lost, stolen or damaged card? {d.replacementsLeft} replacement{d.replacementsLeft === 1 ? '' : 's'} left this year.</p>
          <Link href="/membership/card-replacement" className={buttonClass({ variant: 'secondary', size: 'sm' })}><RotateCcw className="h-4 w-4" /> Replace card</Link>
        </Card>
      )}
      {d.membership && <p className="text-xs text-slate-500">Card ending {d.membership.cardLast4} · updated {fmtDate(new Date())}</p>}
    </div>
  );
}

export default function PhysicalCardTrackingPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Membership" title="Track your printed card" description="Where your printed HNW card is." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

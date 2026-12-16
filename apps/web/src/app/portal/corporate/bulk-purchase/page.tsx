'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Select } from '@hnw/ui';
import { VOLUME_DISCOUNTS } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { formatINR } from '@/lib/format';
import type { Quote, VoucherOrder } from '@/lib/corporate';
import { useCorp } from '@/components/corporate-ui';

interface Plan { tier: string; name: string; status: string; purchasable: boolean; price: { basePaise: number }; priceApproved: boolean; durationMonths: number }

export default function BulkPurchase() {
  const { org, canAdmin } = useCorp();
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ['membership', 'plans'], queryFn: () => api<Plan[]>('/membership/plans') });
  const [tier, setTier] = useState('GOLD');
  const [qty, setQty] = useState(10);
  const [po, setPo] = useState('');
  const [order, setOrder] = useState<VoucherOrder | null>(null);
  const key = useMemo(() => `corp-${org.id}-${Date.now()}`, [org.id, tier, qty]); // eslint-disable-line react-hooks/exhaustive-deps
  const valid = Number.isInteger(qty) && qty >= 1 && qty <= 1000;
  const quote = useQuery({ queryKey: ['corp', 'quote', tier, qty], queryFn: () => api<Quote>(`/corporate/quote?tier=${tier}&quantity=${qty}`), enabled: valid });
  const create = useMutation({ mutationFn: () => api<VoucherOrder>(`/corporate/${org.id}/orders`, { body: { tier, quantity: qty, poNumber: po, idempotencyKey: key } }), onSuccess: setOrder });
  const pay = useMutation({ mutationFn: () => api<VoucherOrder>(`/corporate/${org.id}/orders/${order!.id}/pay`, { body: {} }), onSuccess: (o) => { setOrder(o); qc.invalidateQueries({ queryKey: ['corp', org.id] }); } });
  const buyable = (plans.data ?? []).filter((p) => p.purchasable);
  const err = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong');

  if (order?.status === 'SUCCEEDED') {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Buy memberships" title="Payment received" />
        <Card><CardBody className="space-y-4 text-sm">
          <p className="flex items-center gap-2 text-lg font-semibold text-emerald-700"><CheckCircle2 className="h-6 w-6" /> {order.quantity} {order.plan.name} memberships are ready to assign</p>
          <p>Order {order.code} · {formatINR(order.totalPaise)} incl. GST · invoice {order.invoiceNumber}</p>
          <p className="text-slate-600">Unused cards expire 12 months from today. Payment ran in test mode; no money moved.</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/portal/corporate/card-allocation" className="font-semibold text-orange-600 hover:underline">Assign cards to employees</Link>
            <Link href={`/portal/corporate/billing?order=${order.id}`} className="font-semibold text-navy hover:underline">View tax invoice</Link>
          </div>
        </CardBody></Card>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Buy memberships" title="Buy memberships in bulk" description="Pay once for a number of cards, then assign them to employees or gift them. Each card becomes a 12-month membership from the day it’s activated." />
      {!canAdmin && <Notice tone="info">Only company owners and admins can buy memberships. You can still see the price.</Notice>}
      {org.verificationStatus !== 'VERIFIED' && <Notice tone="warning" title="Verification needed">HNW must verify your company before you can buy. <Link href={`/partner/${org.id}/verification`} className="font-semibold underline">Upload documents</Link></Notice>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="1. Choose plan and quantity" />
          <CardBody className="space-y-4">
            {plans.isLoading ? <LoadingBlock rows={2} /> : plans.error ? <ErrorState error={plans.error} /> : (
              <div className="grid gap-3 sm:grid-cols-2">
                {buyable.map((p) => (
                  <label key={p.tier} className={`cursor-pointer rounded-2xl p-4 ring-1 transition ${tier === p.tier ? 'bg-navy-50 ring-2 ring-navy' : 'ring-navy-100 hover:bg-slate-50'}`}>
                    <input type="radio" name="tier" value={p.tier} checked={tier === p.tier} onChange={() => setTier(p.tier)} className="sr-only" />
                    <span className="block font-semibold text-navy">{p.name}</span>
                    <span className="text-sm">{formatINR(p.price.basePaise)} + GST per card</span>
                    {!p.priceApproved && <span className="block text-xs text-amber-700">Indicative price</span>}
                  </label>
                ))}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Number of cards" htmlFor="qty" hint="1 to 1,000 per order" error={valid ? undefined : 'Enter a whole number from 1 to 1,000'}><Input id="qty" type="number" min={1} max={1000} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></Field>
              <Field label="Purchase order number (optional)" htmlFor="po" hint="Printed on your invoice"><Input id="po" value={po} onChange={(e) => setPo(e.target.value)} maxLength={40} /></Field>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4 text-sm">
              <p className="font-semibold text-navy">Volume discounts (indicative)</p>
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-600">{[...VOLUME_DISCOUNTS].reverse().map((d) => <li key={d.minSeats}>{d.minSeats}+ cards: {d.bps / 100}% off</li>)}</ul>
            </div>
          </CardBody>
        </Card>
        <Card className="lg:sticky lg:top-24 lg:self-start">
          <CardHeader title="2. Summary" />
          <CardBody className="space-y-3 text-sm">
            {!valid ? <p className="text-slate-500">Enter a quantity to see the price.</p> : quote.isLoading ? <LoadingBlock rows={3} /> : quote.error ? <ErrorState error={quote.error} /> : quote.data && (
              <>
                <p className="flex justify-between"><span>{quote.data.quantity} × {quote.data.plan.name} at {formatINR(quote.data.unitPaise)}</span><span>{formatINR(quote.data.grossPaise)}</span></p>
                {quote.data.discountPaise > 0 && <p className="flex justify-between text-emerald-700"><span>Volume discount ({quote.data.discountBps / 100}%)</span><span>−{formatINR(quote.data.discountPaise)}</span></p>}
                <p className="flex justify-between"><span>Taxable value</span><span>{formatINR(quote.data.basePaise)}</span></p>
                <p className="flex justify-between"><span>GST ({quote.data.gstRateBps / 100}%)</span><span>{formatINR(quote.data.gstPaise)}</span></p>
                <p className="flex justify-between border-t border-navy-100 pt-3 text-base font-bold text-navy"><span>Total</span><span data-testid="quote-total">{formatINR(quote.data.totalPaise)}</span></p>
                {!quote.data.plan.priceApproved && <p className="text-xs text-amber-700">Price is indicative until HNW approves it.</p>}
              </>
            )}
            {!order ? (
              <Button className="w-full" disabled={!canAdmin || !valid || org.verificationStatus !== 'VERIFIED'} loading={create.isPending} onClick={() => create.mutate()}>Continue to payment</Button>
            ) : (
              <div className="space-y-2">
                <p className="rounded-xl bg-navy-50 p-3 text-xs">Order {order.code} created for {formatINR(order.totalPaise)}.{order.status === 'FAILED' && ` Last attempt failed: ${order.failureReason ?? 'payment declined'}.`}</p>
                <Button className="w-full" variant="accent" loading={pay.isPending} onClick={() => pay.mutate()}>Pay {formatINR(order.totalPaise)} (test mode)</Button>
                <Button className="w-full" variant="ghost" onClick={() => setOrder(null)}>Change order</Button>
              </div>
            )}
            {(create.error || pay.error) && <p className="text-sm text-danger" role="alert">{err(create.error ?? pay.error)}</p>}
            <p className="flex gap-2 text-xs text-slate-500"><ShieldAlert className="h-4 w-4 shrink-0" /> Payments run in test mode until HNW connects its payment gateway. You’ll get a GST tax invoice.</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

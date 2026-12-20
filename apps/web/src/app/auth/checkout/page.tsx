'use client';
import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, ShieldCheck } from 'lucide-react';
import { Button, Card, ErrorState, Field, Input, LoadingBlock, Notice, Select, buttonClass } from '@hnw/ui';
import { TIER_LABELS, type MembershipTier } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth, type Me } from '@/lib/session';
import { newKey, useMyMembership, usePlans, type MembershipOrder } from '@/lib/membership';
import { formatINR } from '@/lib/format';
import { MembershipCard } from '@/components/membership-card';
import { Steps } from '@/components/checkout-steps';
import { AgentCodeField, clearAgentCode } from '@/components/agent-ui';

const CITIES = ['Pune', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'New Delhi', 'Ahmedabad', 'Kolkata', 'Jaipur', 'Kochi'];

function Checkout({ me }: { me: Me }) {
  const params = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const tier = (params.get('tier') ?? 'PLATINUM').toUpperCase() as MembershipTier;
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api<{ city: string | null; name: string }>('/me/profile') });
  const mine = useMyMembership();
  const [holderName, setHolder] = useState(me.name.replace(/\s*\(Sample\)/, ''));
  const [city, setCity] = useState('');
  const [agentCode, setAgentCode] = useState('');
  const effectiveCity = city || profile.data?.city || 'Pune';
  const plans = usePlans(effectiveCity);
  const plan = plans.data?.find((p) => p.tier === tier);
  const key = useMemo(() => newKey(), []);
  const pay = useMutation({
    mutationFn: async (simulateFailure: boolean) => {
      const order = await api<MembershipOrder>('/membership/checkout', { body: { tier, holderName, city: effectiveCity, idempotencyKey: key, agentCode: agentCode.trim() || undefined } });
      try {
        await api(`/membership/orders/${order.id}/pay`, { body: { simulateFailure } });
      } finally {
        qc.invalidateQueries({ queryKey: ['membership'] });
      }
      return order;
    },
    onSuccess: (o) => { clearAgentCode(); router.push(`/auth/payment-confirmation?order=${o.id}`); },
  });
  if (plans.isLoading || mine.isLoading) return <LoadingBlock rows={6} />;
  if (plans.error) return <ErrorState error={plans.error} />;
  if (!plan || !plan.purchasable) return <Notice tone="warning" title={`${TIER_LABELS[tier] ?? 'This tier'} cannot be purchased`}>It is a proposed tier or no longer offered. <Link className="underline" href="/membership/card-comparison">Compare available cards</Link></Notice>;
  if (mine.data && ['ACTIVE', 'PAID'].includes(mine.data.status)) return <Notice tone="info" title="You already have a membership">Use <Link className="underline" href="/membership/upgrade">upgrade</Link> or <Link className="underline" href="/membership/renewal">renewal</Link> instead.</Notice>;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Card details</h2>
        <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); pay.mutate(false); }}>
          <Field label="Name on card" htmlFor="holder" required><Input id="holder" value={holderName} onChange={(e) => setHolder(e.target.value)} required minLength={2} /></Field>
          <Field label="Home city" htmlFor="city" hint="Benefits depend on partner agreements in your city." required>
            <Select id="city" value={effectiveCity} onChange={(e) => setCity(e.target.value)}>{CITIES.map((c) => <option key={c}>{c}</option>)}</Select>
          </Field>
          <AgentCodeField value={agentCode} onChange={setAgentCode} />
          <div className="rounded-2xl bg-soft p-4 ring-1 ring-navy-100/60">
            <p className="flex items-center gap-2 text-sm font-semibold text-navy"><Lock className="h-4 w-4 text-orange" aria-hidden /> Payment</p>
            <p className="mt-1 text-xs text-slate-600">Test mode: no real money moves. In production, payment is collected by a licensed payment aggregator and card details never reach HNW.</p>
          </div>
          {pay.error && <Notice tone="danger" title="Payment did not go through">{(pay.error as Error).message}. Nothing was charged; you can try again.</Notice>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="accent" loading={pay.isPending} disabled={holderName.trim().length < 2}>Pay {formatINR(plan.price.totalPaise)}</Button>
            <Button type="button" variant="ghost" disabled={pay.isPending} onClick={() => pay.mutate(true)}>Simulate a declined payment</Button>
          </div>
        </form>
      </Card>
      <Card className="p-6">
        <MembershipCard tier={plan.tier} holder={holderName || 'Your name'} />
        <h2 className="mt-5 font-bold text-navy">{plan.name} · {plan.durationMonths} months</h2>
        <dl className="mt-3 space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-slate-600">Membership fee</dt><dd>{formatINR(plan.price.basePaise)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-600">GST (18%)</dt><dd>{formatINR(plan.price.gstPaise)}</dd></div>
          <div className="flex justify-between border-t border-navy-50 pt-2 text-base font-bold text-navy"><dt>Total</dt><dd>{formatINR(plan.price.totalPaise)}</dd></div>
        </dl>
        {!plan.priceApproved && <p className="mt-2 text-xs text-amber-700">Indicative sample price — not yet approved.</p>}
        <p className="mt-4 flex gap-2 text-xs text-slate-500"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />{plan.benefits.length} benefits live in {effectiveCity}. Your term starts when you activate the card.</p>
        <Link href="/membership/card-comparison" className={buttonClass({ variant: 'ghost', size: 'sm', className: 'mt-3' })}>Change plan</Link>
      </Card>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Steps step={2} />
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Checkout</h1>
      <RequireAuth>{(me) => <Suspense fallback={<LoadingBlock />}><Checkout me={me} /></Suspense>}</RequireAuth>
    </div>
  );
}

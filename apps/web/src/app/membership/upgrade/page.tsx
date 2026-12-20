'use client';
import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass, cn } from '@hnw/ui';
import { TIER_ORDER, type MembershipTier } from '@hnw/validation';
import { api } from '@/lib/api';
import { AgentCodeField } from '@/components/agent-ui';
import { RequireAuth } from '@/lib/session';
import { newKey, useMyMembership, usePlans, type MembershipOrder, type Price } from '@/lib/membership';
import { formatINR } from '@/lib/format';
import { MembershipCard } from '@/components/membership-card';

function Upgrade() {
  const params = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const mine = useMyMembership();
  const plans = usePlans(mine.data?.city);
  const higher = (plans.data ?? []).filter((p) => p.purchasable && mine.data && TIER_ORDER.indexOf(p.tier) > TIER_ORDER.indexOf(mine.data.plan.tier));
  const [picked, setPicked] = useState<MembershipTier | null>((params.get('tier') as MembershipTier) ?? null);
  const target = picked && higher.some((p) => p.tier === picked) ? picked : higher[0]?.tier;
  const quote = useQuery({ queryKey: ['upgrade-quote', target], queryFn: () => api<{ to: { tier: MembershipTier; name: string }; price: Price }>(`/membership/upgrade-quote?tier=${target}`), enabled: !!target && mine.data?.status === 'ACTIVE' });
  const key = useMemo(() => newKey(), [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const [agentCode, setAgentCode] = useState('');
  const pay = useMutation({
    mutationFn: async () => {
      const o = await api<MembershipOrder>('/membership/upgrade', { body: { tier: target, idempotencyKey: key, agentCode: agentCode.trim() || undefined } });
      await api(`/membership/orders/${o.id}/pay`, { body: {} });
      return o;
    },
    onSuccess: (o) => { qc.invalidateQueries(); router.push(`/auth/payment-confirmation?order=${o.id}`); },
  });
  if (mine.isLoading || plans.isLoading) return <LoadingBlock rows={5} />;
  if (mine.error) return <ErrorState error={mine.error} />;
  const m = mine.data;
  if (!m || m.status !== 'ACTIVE') return <EmptyState title="Upgrades need an active membership" description="Choose a plan first, or activate your card." action={<Link href="/membership" className={buttonClass()}>Membership</Link>} />;
  if (!higher.length) return <Notice tone="success" title={`You are on our highest available tier (${m.plan.name})`}>Elite is a proposed tier and is not on sale yet.</Notice>;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {higher.map((p) => (
          <button key={p.tier} type="button" onClick={() => setPicked(p.tier)} aria-pressed={target === p.tier} className={cn('rounded-2xl bg-white p-4 text-left ring-1 transition', target === p.tier ? 'ring-2 ring-orange shadow-lift' : 'ring-navy-100/60 hover:shadow-card')}>
            <MembershipCard tier={p.tier} compact className="w-28" />
            <p className="mt-3 font-bold text-navy">{p.name}</p>
            <p className="text-xs text-slate-500">{p.benefits.length} live benefits · {formatINR(p.price.basePaise).replace('.00', '')}/year</p>
          </button>
        ))}
      </div>
      <Card className="p-6">
        <div className="flex flex-wrap items-center gap-4">
          <MembershipCard tier={m.plan.tier} compact className="w-24" />
          <ArrowRight className="h-5 w-5 text-orange" aria-hidden />
          {target && <MembershipCard tier={target} compact className="w-24" />}
          <p className="text-sm text-slate-600">Same card number. A fresh {12}-month term starts today.</p>
        </div>
        {quote.isLoading ? <LoadingBlock rows={3} /> : quote.error ? <ErrorState error={quote.error} /> : quote.data && (
          <dl className="mt-5 max-w-md space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-slate-600">{quote.data.to.name} fee</dt><dd>{formatINR(quote.data.price.basePaise)}</dd></div>
            <div className="flex justify-between text-emerald-700"><dt>Credit for unused {m.plan.name} term</dt><dd>− {formatINR(quote.data.price.creditPaise)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">GST (18%)</dt><dd>{formatINR(quote.data.price.gstPaise)}</dd></div>
            <div className="flex justify-between border-t border-navy-50 pt-2 text-base font-bold text-navy"><dt>To pay now</dt><dd>{formatINR(quote.data.price.totalPaise)}</dd></div>
          </dl>
        )}
        <div className="mt-4 max-w-sm"><AgentCodeField value={agentCode} onChange={setAgentCode} /></div>
        {pay.error && <Notice tone="danger" className="mt-4">{(pay.error as Error).message}</Notice>}
        <Button variant="accent" className="mt-5" loading={pay.isPending} disabled={!quote.data} onClick={() => pay.mutate()}>Upgrade and pay{quote.data ? ` ${formatINR(quote.data.price.totalPaise)}` : ''}</Button>
        <p className="mt-2 text-xs text-slate-500">Test-mode payment. Benefit usage counters restart with the new term.</p>
      </Card>
    </div>
  );
}

export default function UpgradePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Membership</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Upgrade your card</h1>
      <RequireAuth>{() => <Suspense fallback={<LoadingBlock />}><Upgrade /></Suspense>}</RequireAuth>
    </div>
  );
}

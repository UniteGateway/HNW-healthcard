'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { membershipPrice, RENEWAL_WINDOW_DAYS, addMonths } from '@hnw/validation';
import { api } from '@/lib/api';
import { AgentCodeField } from '@/components/agent-ui';
import { RequireAuth } from '@/lib/session';
import { newKey, useMyMembership, fmtValid, type MembershipOrder } from '@/lib/membership';
import { fmtDate, formatINR } from '@/lib/format';
import { MembershipCard } from '@/components/membership-card';

function Renewal() {
  const qc = useQueryClient();
  const router = useRouter();
  const q = useMyMembership();
  const key = useMemo(() => newKey(), []);
  const [agentCode, setAgentCode] = useState('');
  const pay = useMutation({
    mutationFn: async () => {
      const o = await api<MembershipOrder>('/membership/renew', { body: { idempotencyKey: key, agentCode: agentCode.trim() || undefined } });
      await api(`/membership/orders/${o.id}/pay`, { body: {} });
      return o;
    },
    onSuccess: (o) => { qc.invalidateQueries(); router.push(`/auth/payment-confirmation?order=${o.id}`); },
  });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} />;
  const m = q.data;
  if (!m || !['ACTIVE', 'EXPIRED'].includes(m.status)) return <EmptyState title="Nothing to renew" description="Renewal is available for active or expired memberships." action={<Link href="/membership" className={buttonClass()}>Membership</Link>} />;
  const price = membershipPrice(m.plan.pricePaise, m.plan.gstRateBps);
  const end = m.endsAt ? new Date(m.endsAt) : new Date();
  const from = end > new Date() ? end : new Date();
  const opensOn = new Date(end.getTime() - RENEWAL_WINDOW_DAYS * 86_400_000);
  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <Card className="p-6"><MembershipCard tier={m.plan.tier} holder={m.holderName} number={m.cardNumber} validThru={fmtValid(m.endsAt)} /><p className="mt-4 text-sm text-slate-600">{m.status === 'EXPIRED' ? 'Expired on' : 'Valid until'} <strong className="text-navy">{fmtDate(m.endsAt)}</strong></p></Card>
      <Card className="p-6">
        {m.canRenew ? (
          <>
            <h2 className="text-xl font-bold text-navy">Renew {m.plan.name} for {m.plan.durationMonths} months</h2>
            <p className="mt-1 text-sm text-slate-600">New expiry: <strong>{fmtDate(addMonths(from, m.plan.durationMonths))}</strong>. Days you have left are kept.</p>
            <dl className="mt-4 max-w-sm space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-slate-600">Fee</dt><dd>{formatINR(price.basePaise)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-600">GST</dt><dd>{formatINR(price.gstPaise)}</dd></div>
              <div className="flex justify-between border-t border-navy-50 pt-2 font-bold text-navy"><dt>Total</dt><dd>{formatINR(price.totalPaise)}</dd></div>
            </dl>
            <div className="mt-4 max-w-sm"><AgentCodeField value={agentCode} onChange={setAgentCode} /></div>
            {pay.error && <Notice tone="danger" className="mt-4">{(pay.error as Error).message}</Notice>}
            <Button variant="accent" className="mt-5" loading={pay.isPending} onClick={() => pay.mutate()}>Renew and pay {formatINR(price.totalPaise)}</Button>
          </>
        ) : (
          <div className="flex gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-navy-50 text-navy"><CalendarClock className="h-6 w-6" /></span>
            <div>
              <h2 className="text-xl font-bold text-navy">Renewal opens on {fmtDate(opensOn)}</h2>
              <p className="mt-1 text-sm text-slate-600">You can renew in the last {RENEWAL_WINDOW_DAYS} days of your membership. We will remind you before then. Want more now? <Link href="/membership/upgrade" className="font-medium text-orange-600 underline">Upgrade</Link>.</p>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function RenewalPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Membership</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Renewal</h1>
      <RequireAuth>{() => <Renewal />}</RequireAuth>
    </div>
  );
}

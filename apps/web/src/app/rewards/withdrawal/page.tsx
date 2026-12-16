'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice } from '@hnw/ui';
import { REWARD_LIMITS, rewardWithdrawSchema } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { usePayouts, useRewardsSummary } from '@/lib/rewards';
import { RewardsShell, SampleNotice } from '@/components/rewards-ui';

function Inner() {
  const router = useRouter();
  const qc = useQueryClient();
  const pq = usePayouts();
  const sq = useRewardsSummary();
  const [method, setMethod] = useState<'UPI' | 'BANK'>('UPI');
  const [f, setF] = useState({ amount: '', upiId: '', accountNumber: '', ifsc: '', holderName: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: (body: unknown) => api<{ code: string }>('/rewards/payouts', { body }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['rewards'] }); router.push('/rewards/payout-details?requested=1'); },
  });
  if (pq.isLoading || sq.isLoading) return <LoadingBlock rows={4} />;
  if (pq.error) return <ErrorState error={pq.error} onRetry={() => pq.refetch()} />;
  const available = Math.max(0, pq.data!.balances.availablePaise);
  const open = pq.data!.payouts.find((p) => p.status === 'REQUESTED');
  const phoneOk = sq.data?.phoneVerified;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = method === 'UPI' ? { method, amountPaise: Math.round(Number(f.amount) * 100), upiId: f.upiId, holderName: f.holderName } : { method, amountPaise: Math.round(Number(f.amount) * 100), accountNumber: f.accountNumber, ifsc: f.ifsc, holderName: f.holderName };
    const r = rewardWithdrawSchema.safeParse(body);
    const errs: Record<string, string> = {};
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message;
    if ((body.amountPaise || 0) > available) errs.amountPaise = `You can withdraw up to ${formatINR(available)}`;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    m.mutate(r.data);
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card>
        <CardHeader title={`Available: ${formatINR(available)}`} description="Money goes only to an account in your own name." />
        <CardBody>
          {!phoneOk ? <Notice tone="warning" title="Verify your mobile number first">Withdrawals need a verified mobile number. <Link href="/auth/mobile-otp" className="font-semibold underline">Verify now</Link></Notice>
            : open ? <Notice tone="info" title="A withdrawal is already being processed">{formatINR(open.amountPaise)} to {open.maskedTo} ({open.code}). You can ask for another once it’s done.</Notice>
            : available < REWARD_LIMITS.minWithdrawPaise ? <Notice tone="info" title="Not enough to withdraw yet">The smallest withdrawal is {formatINR(REWARD_LIMITS.minWithdrawPaise)}.</Notice>
            : (
            <form onSubmit={submit} className="space-y-4" noValidate>
              <fieldset className="flex gap-2" aria-label="Send to">
                {(['UPI', 'BANK'] as const).map((v) => (
                  <label key={v} className={`flex-1 cursor-pointer rounded-2xl px-4 py-3 text-center text-sm font-semibold ring-1 ${method === v ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-navy-100'}`}>
                    <input type="radio" name="method" value={v} checked={method === v} onChange={() => setMethod(v)} className="sr-only" />{v === 'UPI' ? 'UPI ID' : 'Bank account'}
                  </label>
                ))}
              </fieldset>
              <Field label="Amount (₹)" htmlFor="amount" error={errors.amountPaise} required><Input id="amount" inputMode="decimal" value={f.amount} onChange={set('amount')} placeholder={String(available / 100)} /></Field>
              <Field label="Account holder’s name" htmlFor="holder" hint="Must be you." error={errors.holderName} required><Input id="holder" value={f.holderName} onChange={set('holderName')} autoComplete="name" /></Field>
              {method === 'UPI' ? (
                <Field label="UPI ID" htmlFor="upi" error={errors.upiId} required><Input id="upi" value={f.upiId} onChange={set('upiId')} placeholder="name@bank" autoComplete="off" /></Field>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Account number" htmlFor="acct" error={errors.accountNumber} required><Input id="acct" inputMode="numeric" value={f.accountNumber} onChange={set('accountNumber')} autoComplete="off" /></Field>
                  <Field label="IFSC" htmlFor="ifsc" error={errors.ifsc} required><Input id="ifsc" value={f.ifsc} onChange={(e) => setF({ ...f, ifsc: e.target.value.toUpperCase() })} autoComplete="off" /></Field>
                </div>
              )}
              {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
              <Button type="submit" variant="accent" className="w-full" loading={m.isPending}>Request withdrawal</Button>
            </form>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="What happens next" />
        <CardBody className="space-y-2 text-sm text-slate-700">
          <p>HNW checks the request, usually within 2 working days, then sends the money through its payment provider.</p>
          <p>Your account details are stored encrypted and shown only to HNW finance staff while the request is open.</p>
          <p>If the same account is used by other members, the request is checked more carefully.</p>
          <p className="text-xs text-slate-500">Tax: rewards may be taxable income for you. HNW will follow the tax deduction rules that apply once its tax adviser confirms them.</p>
          <SampleNotice />
        </CardBody>
      </Card>
    </div>
  );
}

export default function Withdrawal() {
  return <RewardsShell title="Withdraw rewards" description="Send released rewards to your bank account or UPI ID."><RequireAuth>{() => <Inner />}</RequireAuth></RewardsShell>;
}

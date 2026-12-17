'use client';
import Link from 'next/link';
import { ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { useMe } from '@/lib/session';
import { useMyMembership, usePlans } from '@/lib/membership';
import { PlanCard, ProposedNotice } from '@/components/membership-ui';
import { Steps } from '@/components/checkout-steps';

export default function MembershipSelection() {
  const { data: me } = useMe();
  const mine = useMyMembership(!!me);
  const plans = usePlans(mine.data?.city ?? 'Pune');
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Steps step={1} />
      <h1 className="text-3xl font-bold tracking-tight text-navy">Choose your membership</h1>
      <p className="mt-1 text-sm text-slate-600">You can upgrade at any time; we credit the unused part of your current plan.</p>
      <div className="mt-8">
        {plans.isLoading ? <LoadingBlock rows={6} /> : plans.error ? <ErrorState error={plans.error} onRetry={() => plans.refetch()} /> : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-5">
            {plans.data!.map((p) => (
              <PlanCard key={p.tier} plan={p} highlight={p.tier === 'PLATINUM'} action={p.purchasable ? <Link href={`/auth/checkout?tier=${p.tier}`} className={buttonClass({ variant: p.tier === 'PLATINUM' ? 'accent' : 'primary', className: 'w-full' })}>Continue with {p.name}</Link> : undefined} />
            ))}
          </div>
        )}
      </div>
      <ProposedNotice className="mt-8" />
    </div>
  );
}

'use client';
import Link from 'next/link';
import { Check, Crown, Users } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { BENEFIT_CATEGORY_LABELS, type BenefitCategory, type MembershipTier } from '@hnw/validation';
import { useMe } from '@/lib/session';
import { useMyMembership, usePlans } from '@/lib/membership';
import { MembershipCard } from '@/components/membership-card';
import { PriceTag, ProposedNotice, usageLabel } from '@/components/membership-ui';

export function TierDetail({ tier }: { tier: MembershipTier }) {
  const { data: me } = useMe();
  const mine = useMyMembership(!!me);
  const plans = usePlans(mine.data?.city ?? 'Pune');
  if (plans.isLoading) return <div className="mx-auto max-w-6xl p-8"><LoadingBlock rows={6} /></div>;
  if (plans.error) return <div className="mx-auto max-w-6xl p-8"><ErrorState error={plans.error} onRetry={() => plans.refetch()} /></div>;
  const plan = plans.data!.find((p) => p.tier === tier);
  if (!plan) return <div className="mx-auto max-w-6xl p-8"><Notice tone="info">This tier is not offered.</Notice></div>;
  const isMine = mine.data?.plan.tier === tier && mine.data.status === 'ACTIVE';
  const elite = tier === 'ELITE';
  return (
    <div className={elite ? 'bg-gradient-to-b from-[#0d0d10] to-soft to-[480px]' : 'bg-gradient-to-b from-navy-900 to-soft to-[480px]'}>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 text-white sm:px-6 lg:grid-cols-[1fr_420px] lg:items-center">
        <div className="animate-fade-up">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-orange-300">{elite ? 'Elite preview' : 'HNW membership'}</p>
          <h1 className="mt-2 flex items-center gap-3 text-4xl font-bold tracking-tight sm:text-5xl">{plan.name}{elite && <Crown className="h-9 w-9 text-gold" aria-hidden />}</h1>
          <p className="mt-3 max-w-lg text-lg text-white/80">{plan.tagline}</p>
          {plan.familySeats > 0 && <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm ring-1 ring-white/20"><Users className="h-4 w-4 text-orange" /> You + {plan.familySeats} family member{plan.familySeats > 1 ? 's' : ''}</p>}
        </div>
        <MembershipCard tier={tier} className="w-full max-w-sm justify-self-center lg:rotate-[-4deg]" holder={isMine ? mine.data!.holderName : undefined} />
      </div>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 pb-14 sm:px-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title={elite ? 'What Elite is expected to include' : 'Included benefits'} description={elite ? 'Elite is a proposed tier. Nothing below is on sale or guaranteed.' : `Live in ${mine.data?.city ?? 'Pune'} today.`} />
          <CardBody>
            {elite ? (
              <ul className="space-y-2 text-sm text-slate-700">
                <li>• Everything in Platinum, with higher usage limits</li>
                <li>• Coverage for a larger family</li>
                <li>• Priority partner access, subject to signed agreements</li>
              </ul>
            ) : plan.benefits.length === 0 ? <p className="text-sm text-slate-500">No benefits are live in this city yet.</p> : (
              <ul className="divide-y divide-navy-50">
                {plan.benefits.map((b) => (
                  <li key={b.id} className="flex gap-3 py-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><Check className="h-4 w-4" aria-hidden /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">{b.title}</p><Badge>{BENEFIT_CATEGORY_LABELS[b.category as BenefitCategory]}</Badge>{b.familyEligible && <Badge tone="info">Family</Badge>}</div>
                      <p className="text-sm text-slate-600">{b.description}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{usageLabel(b)}{b.partner && b.partner !== 'HNW' && ` · ${b.partner}`}{b.cities.length > 0 && ` · ${b.cities.join(', ')}`}{b.restrictions && ` · ${b.restrictions}`}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {plan.pendingBenefits > 0 && !elite && <p className="mt-4 text-xs text-slate-500">{plan.pendingBenefits} further benefit(s) are in other cities or awaiting signed partner agreements — not available yet.</p>}
          </CardBody>
        </Card>
        <div className="space-y-4">
          <Card className="p-6">
            {plan.purchasable ? <PriceTag plan={plan} size="lg" /> : <p className="text-sm text-slate-600">Elite is <strong>not available to buy</strong>. It will launch only after HNW approves its benefits, partner agreements and pricing.</p>}
            <div className="mt-5 space-y-2">
              {isMine ? <Badge tone="success">This is your plan</Badge>
                : plan.purchasable && mine.data?.status === 'ACTIVE' && plan.price.basePaise > mine.data.plan.pricePaise ? <Link href={`/membership/upgrade?tier=${tier}`} className={buttonClass({ variant: 'accent', className: 'w-full' })}>Upgrade to {plan.name}</Link>
                : plan.purchasable && !mine.data?.status?.match(/ACTIVE|PAID/) ? <Link href={`/auth/checkout?tier=${tier}`} className={buttonClass({ variant: 'accent', className: 'w-full' })}>Choose {plan.name}</Link> : null}
              <Link href="/membership/card-comparison" className={buttonClass({ variant: 'secondary', className: 'w-full' })}>Compare all cards</Link>
            </div>
          </Card>
          <ProposedNotice />
        </div>
      </div>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { Check, Info, Minus, Users } from 'lucide-react';
import { Badge, Card, buttonClass, cn } from '@hnw/ui';
import { BENEFIT_CATEGORY_LABELS, type BenefitCategory } from '@hnw/validation';
import { formatINR } from '@/lib/format';
import type { MyBenefit, Plan, PublicBenefit } from '@/lib/membership';
import { tierSlug } from '@/lib/membership';
import { MembershipCard } from './membership-card';

export function PriceTag({ plan, size = 'md' }: { plan: Plan; size?: 'md' | 'lg' }) {
  return (
    <div>
      <p className={cn('font-bold tracking-tight text-navy', size === 'lg' ? 'text-4xl' : 'text-2xl')}>
        {formatINR(plan.price.basePaise).replace('.00', '')}
        <span className="ml-1 text-sm font-medium text-slate-500">/ {plan.durationMonths === 12 ? 'year' : `${plan.durationMonths} months`}</span>
      </p>
      <p className="text-xs text-slate-500">+ GST {formatINR(plan.price.gstPaise)} · {formatINR(plan.price.totalPaise)} total</p>
      {!plan.priceApproved && <p className="mt-1 text-[11px] font-medium text-amber-700">Indicative sample price — not yet approved</p>}
    </div>
  );
}

export const usageLabel = (b: Pick<PublicBenefit, 'limitCount' | 'period'>) =>
  b.limitCount == null ? 'Included' : `${b.limitCount} per ${b.period === 'MONTH' ? 'month' : b.period === 'TERM' ? 'membership' : 'year'}`;

/** Plan card used on the membership home and selection screens. */
export function PlanCard({ plan, action, highlight, current }: { plan: Plan; action?: React.ReactNode; highlight?: boolean; current?: boolean }) {
  return (
    <Card className={cn('flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lift', highlight && 'ring-2 ring-orange', !plan.purchasable && 'opacity-95')}>
      <div className="bg-gradient-to-br from-soft to-white p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange">{plan.tagline}</p>
            <h3 className="mt-1 text-xl font-bold text-navy">{plan.name}</h3>
          </div>
          {current ? <Badge tone="success">Your plan</Badge> : highlight ? <Badge tone="orange">Popular</Badge> : !plan.purchasable ? <Badge tone="warning">Proposed</Badge> : null}
        </div>
        <MembershipCard tier={plan.tier} className="mx-auto mt-4 w-[78%]" />
      </div>
      <div className="flex flex-1 flex-col p-5">
        {plan.purchasable ? <PriceTag plan={plan} /> : <p className="text-sm text-slate-600">Not available to buy. Elite launches only after HNW approves its benefits, partners and pricing.</p>}
        {plan.familySeats > 0 && <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-700"><Users className="h-4 w-4 text-orange" aria-hidden /> Covers you + {plan.familySeats} family member{plan.familySeats > 1 ? 's' : ''}</p>}
        <ul className="mt-4 space-y-2 text-sm">
          {plan.benefits.slice(0, 6).map((b) => (
            <li key={b.id} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden /><span><span className="font-medium text-navy">{b.title}</span>{b.partner && b.partner !== 'HNW' && <span className="block text-xs text-slate-500">at {b.partner}</span>}</span></li>
          ))}
        </ul>
        {plan.pendingBenefits > 0 && (
          <p className="mt-3 flex gap-1.5 text-xs text-slate-500"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{plan.pendingBenefits} more benefit{plan.pendingBenefits > 1 ? 's' : ''} in other cities or awaiting signed partner agreements — not available yet.</p>
        )}
        <div className="mt-auto flex flex-col gap-2 pt-5">
          {action}
          <Link href={`/membership/${tierSlug(plan.tier)}`} className="text-center text-sm font-medium text-navy hover:text-orange-600">See full details</Link>
        </div>
      </div>
    </Card>
  );
}

/** Benefit-by-benefit comparison of live benefits across tiers. */
export function ComparisonTable({ plans }: { plans: Plan[] }) {
  const rows = new Map<string, { title: string; category: string; cells: Record<string, PublicBenefit | undefined> }>();
  for (const p of plans) for (const b of p.benefits) {
    const key = `${b.category}:${b.code.replace(/_(PUNE|MUMBAI)$/, '')}`;
    if (!rows.has(key)) rows.set(key, { title: ((t) => t.charAt(0).toUpperCase() + t.slice(1))(b.title.replace(/^\d+ /, '')), category: b.category, cells: {} });
    rows.get(key)!.cells[p.tier] = b;
  }
  return (
    <div className="overflow-x-auto rounded-2xl bg-white shadow-card ring-1 ring-navy-100/60">
      <table className="min-w-full text-sm">
        <caption className="sr-only">Membership tier comparison</caption>
        <thead>
          <tr className="border-b border-navy-50">
            <th scope="col" className="px-4 py-4 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Benefit</th>
            {plans.map((p) => (
              <th key={p.tier} scope="col" className="min-w-[130px] px-4 py-4 text-left">
                <MembershipCard tier={p.tier} compact className="w-24" />
                <p className="mt-2 font-bold text-navy">{p.name}</p>
                <p className="text-xs font-normal text-slate-500">{p.purchasable ? `${formatINR(p.price.basePaise).replace('.00', '')} / year` : 'Proposed'}</p>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-navy-50">
          <tr>
            <th scope="row" className="px-4 py-3 text-left font-medium text-navy">Family members covered</th>
            {plans.map((p) => <td key={p.tier} className="px-4 py-3">{p.familySeats ? `+${p.familySeats}` : <Minus className="h-4 w-4 text-slate-300" aria-label="None" />}</td>)}
          </tr>
          {[...rows.values()].map((r) => (
            <tr key={r.title + r.category}>
              <th scope="row" className="px-4 py-3 text-left font-normal">
                <span className="font-medium text-navy">{r.title}</span>
                <span className="block text-xs text-slate-500">{BENEFIT_CATEGORY_LABELS[r.category as BenefitCategory]}</span>
              </th>
              {plans.map((p) => {
                const b = r.cells[p.tier];
                return <td key={p.tier} className="px-4 py-3">{b ? <span className="inline-flex items-center gap-1.5 text-emerald-700"><Check className="h-4 w-4" aria-hidden /><span className="text-xs font-medium">{usageLabel(b)}</span></span> : <Minus className="h-4 w-4 text-slate-300" aria-label="Not included" />}</td>;
              })}
            </tr>
          ))}
          <tr>
            <th scope="row" className="px-4 py-3" />
            {plans.map((p) => (
              <td key={p.tier} className="px-4 py-4">
                {p.purchasable ? <Link href={`/auth/checkout?tier=${p.tier}`} className={buttonClass({ size: 'sm', variant: p.tier === 'PLATINUM' ? 'accent' : 'primary' })}>Choose {p.name}</Link> : <Badge tone="warning">Not yet available</Badge>}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Benefit balances for the member's own card. */
export function BenefitBalances({ benefits }: { benefits: MyBenefit[] }) {
  if (!benefits.length) return <p className="text-sm text-slate-500">No benefits are live for your city yet.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {benefits.map((b) => {
        const pct = b.limitCount ? Math.min(100, (b.used / b.limitCount) * 100) : 0;
        return (
          <li key={b.id} className="rounded-2xl bg-soft p-4 ring-1 ring-navy-100/60">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold leading-snug text-navy">{b.title}</p>
                <p className="text-xs text-slate-500">{BENEFIT_CATEGORY_LABELS[b.category as BenefitCategory]}{b.partner && b.partner !== 'HNW' ? ` · ${b.partner}` : ''}</p>
              </div>
              {b.limitCount != null ? (
                <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-bold', b.remaining ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>{b.remaining} left</span>
              ) : (
                <span className="shrink-0 rounded-full bg-navy-50 px-2 py-0.5 text-xs font-semibold text-navy">Included</span>
              )}
            </div>
            {b.limitCount != null && (
              <div className="mt-3">
                <div className="h-2 overflow-hidden rounded-full bg-white ring-1 ring-navy-100/60" role="progressbar" aria-valuenow={b.used} aria-valuemin={0} aria-valuemax={b.limitCount} aria-label={`${b.title} used`}>
                  <div className="h-full rounded-full bg-gradient-to-r from-orange to-gold" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{b.used} of {b.limitCount} used this {b.period === 'MONTH' ? 'month' : b.period === 'TERM' ? 'membership' : 'membership year'}</p>
              </div>
            )}
            {b.restrictions && <p className="mt-2 text-[11px] text-slate-500">{b.restrictions}</p>}
          </li>
        );
      })}
    </ul>
  );
}

export function ProposedNotice({ className }: { className?: string }) {
  return (
    <p className={cn('rounded-2xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 ring-1 ring-amber-200', className)}>
      Benefits are shown only where a signed, active partner agreement covers your city. Proposed benefits — such as free MRI/CT, pharmacy savings,
      express delivery and the insurance incentive — are not offered until partners and, where required, licensed insurers approve them. All plans,
      prices and partners in this demo are fictional sample data.
    </p>
  );
}

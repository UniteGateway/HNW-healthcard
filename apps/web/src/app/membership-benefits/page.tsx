'use client';
import { useState } from 'react';
import { Check, Users } from 'lucide-react';
import { Badge, ErrorState, LoadingBlock, Select } from '@hnw/ui';
import { BENEFIT_CATEGORY_LABELS, TIER_LABELS, type BenefitCategory } from '@hnw/validation';
import { usePlans, type PublicBenefit } from '@/lib/membership';
import { usageLabel, ProposedNotice } from '@/components/membership-ui';
import { LinkButton } from '@/components/link-button';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, Section } from '@/components/site-blocks';

const CITIES = ['Pune', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'New Delhi'];

export default function MembershipBenefits() {
  const [city, setCity] = useState('Pune');
  const plans = usePlans(city);
  // Group every live benefit by category, noting which tiers include it.
  const byCat = new Map<string, Map<string, { b: PublicBenefit; tiers: string[] }>>();
  for (const p of plans.data ?? []) {
    if (p.status !== 'ACTIVE') continue;
    for (const b of p.benefits) {
      const cat = byCat.get(b.category) ?? new Map();
      const e = cat.get(b.code) ?? { b, tiers: [] };
      e.tiers.push(`${TIER_LABELS[p.tier]}${b.limitCount != null ? ` (${usageLabel(b).toLowerCase()})` : ''}`);
      cat.set(b.code, e); byCat.set(b.category, cat);
    }
  }
  const pending = (plans.data ?? []).reduce((t, p) => t + p.pendingBenefits, 0);
  return (
    <div>
      <PageHero image={IMG.familyHome} priority eyebrow="Membership" title="Membership benefits" description="What each HNW card includes in your city, with the limits that apply. Only benefits backed by a signed partner agreement are shown." />
      <Section>
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <label htmlFor="mb-city" className="text-sm font-medium text-navy">Show benefits live in</label>
          <Select id="mb-city" value={city} onChange={(e) => setCity(e.target.value)} className="w-48">{CITIES.map((c) => <option key={c}>{c}</option>)}</Select>
          {pending > 0 && <span className="text-xs text-slate-500">{pending} more benefit(s) are waiting for partner agreements and are not shown.</span>}
        </div>
        {plans.isLoading ? <LoadingBlock rows={6} /> : plans.error ? <ErrorState error={plans.error} onRetry={() => plans.refetch()} /> : byCat.size === 0 ? (
          <p className="rounded-2xl bg-white p-6 text-sm text-slate-600 ring-1 ring-navy-100/60">No benefits are live in {city} yet. Membership still gives you the digital card, records vault and booking tools.</p>
        ) : (
          <div className="space-y-8">
            {[...byCat].map(([cat, items]) => (
              <div key={cat}>
                <h2 className="text-lg font-semibold text-navy">{BENEFIT_CATEGORY_LABELS[cat as BenefitCategory] ?? cat}</h2>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  {[...items.values()].map(({ b, tiers }) => (
                    <div key={b.code} className="rounded-2xl bg-white p-5 ring-1 ring-navy-100/60">
                      <div className="flex items-start gap-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600"><Check className="h-4 w-4" aria-hidden /></span>
                        <div className="min-w-0">
                          <h3 className="font-semibold text-navy">{b.title}</h3>
                          <p className="mt-1 text-sm text-slate-600">{b.description}</p>
                          <p className="mt-2 text-xs text-slate-500"><span className="font-medium text-slate-600">Included in:</span> {tiers.join(' · ')}</p>
                          {b.restrictions && <p className="mt-1 text-xs text-slate-500">{b.restrictions}</p>}
                          <div className="mt-2 flex flex-wrap gap-1.5">{b.familyEligible && <Badge tone="info"><Users className="mr-1 inline h-3 w-3" aria-hidden />Family can use</Badge>}{b.partner && <Badge tone="neutral">With {b.partner}</Badge>}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <ProposedNotice className="mt-8" />
      </Section>
      <CtaBand title="Pick the card that fits" text="Compare prices, family seats and benefits side by side.">
        <LinkButton href="/membership-comparison" variant="accent">Compare cards</LinkButton>
        <LinkButton href="/membership" variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">Join HNW</LinkButton>
      </CtaBand>
    </div>
  );
}

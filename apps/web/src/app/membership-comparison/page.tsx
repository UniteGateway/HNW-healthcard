'use client';
import { useState } from 'react';
import { ErrorState, LoadingBlock, Select } from '@hnw/ui';
import { usePlans } from '@/lib/membership';
import { ComparisonTable, PlanCard, ProposedNotice } from '@/components/membership-ui';
import { LinkButton } from '@/components/link-button';
import { IMG, PageHero } from '@/components/visuals';
import { Section } from '@/components/site-blocks';

const CITIES = ['Pune', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'New Delhi'];

export default function MembershipComparison() {
  const [city, setCity] = useState('Pune');
  const plans = usePlans(city);
  const live = (plans.data ?? []).filter((p) => p.status === 'ACTIVE');
  return (
    <div>
      <PageHero image={IMG.familyGenerations} priority eyebrow="Membership" title="Compare membership cards" description="Oxygen, Silver, Gold and Platinum side by side. Elite is a proposed tier and can’t be bought yet." />
      <Section>
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <label htmlFor="mc-city" className="text-sm font-medium text-navy">Benefits available in</label>
          <Select id="mc-city" value={city} onChange={(e) => setCity(e.target.value)} className="w-48">{CITIES.map((c) => <option key={c}>{c}</option>)}</Select>
        </div>
        {plans.isLoading ? <LoadingBlock rows={6} /> : plans.error ? <ErrorState error={plans.error} onRetry={() => plans.refetch()} /> : (
          <div className="space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{live.map((p) => <PlanCard key={p.id} plan={p} highlight={p.tier === 'GOLD'} action={p.purchasable ? <LinkButton href={`/auth/checkout?tier=${p.tier}`} variant={p.tier === "GOLD" ? "accent" : "secondary"} className="w-full">Choose {p.name}</LinkButton> : undefined} />)}</div>
            <ComparisonTable plans={plans.data!} />
          </div>
        )}
        <ProposedNotice className="mt-8" />
      </Section>
    </div>
  );
}

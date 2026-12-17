'use client';
import { useState } from 'react';
import { ErrorState, LoadingBlock, Select } from '@hnw/ui';
import { useMe } from '@/lib/session';
import { useMyMembership, usePlans } from '@/lib/membership';
import { ComparisonTable, ProposedNotice } from '@/components/membership-ui';
import { IMG, PageHero } from '@/components/visuals';

const CITIES = ['Pune', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'New Delhi'];

export default function CardComparison() {
  const { data: me } = useMe();
  const mine = useMyMembership(!!me);
  const [city, setCity] = useState<string>('');
  const effective = city || mine.data?.city || 'Pune';
  const plans = usePlans(effective);
  return (
    <div>
      <PageHero size="sm" image={IMG.familyGenerations} eyebrow="Membership" title="Compare HNW cards" description="Live benefits for each tier in your city. Elite is a proposed tier and cannot be bought yet." />
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="city" className="text-sm font-medium text-navy">Benefits available in</label>
          <Select id="city" value={effective} onChange={(e) => setCity(e.target.value)} className="w-48">
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </div>
        {plans.isLoading ? <LoadingBlock rows={6} /> : plans.error ? <ErrorState error={plans.error} onRetry={() => plans.refetch()} /> : <ComparisonTable plans={plans.data!} />}
        <ProposedNotice />
      </div>
    </div>
  );
}

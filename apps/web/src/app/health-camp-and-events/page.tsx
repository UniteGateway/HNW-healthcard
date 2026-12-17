'use client';
import { useState } from 'react';
import { Tabs } from '@hnw/ui';
import { IMG, PageHero } from '@/components/visuals';
import { ContentGrid } from '@/components/site-ui';
import { Section } from '@/components/site-blocks';

export default function Events() {
  const [when, setWhen] = useState<'upcoming' | 'past'>('upcoming');
  return (
    <div>
      <PageHero image={IMG.community} priority eyebrow="Health camps & events" title="Health camps, screenings and talks" description="Free screening camps with partner teams, children’s check-up days and online sessions. Registration helps us plan staff and supplies." />
      <Section>
        <div className="mb-6"><Tabs value={when} onChange={setWhen} items={[{ value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }]} /></div>
        <ContentGrid key={when} kind="EVENT" past={when === 'past'} empty={when === 'upcoming' ? { title: 'No upcoming events', description: 'New camps and talks appear here as they are announced.' } : { title: 'No past events', description: 'Past events appear here.' }} />
        <p className="mt-8 text-xs text-slate-500">Screening camps don’t diagnose conditions; anyone with unusual readings is advised to see a doctor.</p>
      </Section>
    </div>
  );
}

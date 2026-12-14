import type { Metadata } from 'next';
import { HeartHandshake, Laptop, Scale, Sprout } from 'lucide-react';
import { IMG, PageHero } from '@/components/visuals';
import { ContentGrid } from '@/components/site-ui';
import { FeatureGrid, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Careers — HNW' };

export default function Careers() {
  return (
    <div>
      <PageHero image={IMG.telemedicine} priority eyebrow="Careers" title="Build healthcare people can trust" description="Join a team making care, records and health costs simpler for families across India." />
      <Section title="Open roles"><ContentGrid kind="JOB" empty={{ title: 'No open roles right now', description: 'New roles appear here as they open. You can still write to us from the contact page.' }} /></Section>
      <Section tone="soft" title="How we work">
        <FeatureGrid cols={4} items={[
          { icon: HeartHandshake, title: 'Patients first', text: 'Privacy, safety and honesty come before growth.' },
          { icon: Scale, title: 'Do it properly', text: 'We work within healthcare, privacy and financial rules, not around them.' },
          { icon: Laptop, title: 'Flexible', text: 'Hybrid work for most roles, with time together in our offices.' },
          { icon: Sprout, title: 'Grow with us', text: 'Learning budgets and clear paths for every role.' },
        ]} />
        <p className="mt-6 text-xs text-slate-500">HNW is an equal-opportunity employer. We never ask for payment from applicants.</p>
      </Section>
    </div>
  );
}

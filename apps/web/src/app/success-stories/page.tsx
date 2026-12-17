import type { Metadata } from 'next';
import { Notice } from '@hnw/ui';
import { IMG, PageHero } from '@/components/visuals';
import { ContentGrid } from '@/components/site-ui';
import { Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Success stories — HNW' };

export default function SuccessStories() {
  return (
    <div>
      <PageHero image={IMG.familyHome} priority eyebrow="Stories" title="How people use HNW" description="Examples of families and hospitals using HNW. Each story says whether it is illustrative or shared by a real person with their consent." />
      <Section>
        <Notice tone="info" className="mb-6">We never publish a real person’s story without their written consent, and never as a medical claim. Stories marked “Illustrative” are examples, not real accounts.</Notice>
        <ContentGrid kind="STORY" empty={{ title: 'No stories yet', description: 'Stories appear here as they are published.' }} />
      </Section>
    </div>
  );
}

import type { Metadata } from 'next';
import { LegalView } from './legal-view';
import { IMG, PageHero } from '@/components/visuals';

export const metadata: Metadata = { title: 'Legal & privacy — HNW' };

export default function Legal() {
  return (
    <div>
      <PageHero size="sm" image={IMG.familyGenerations} eyebrow="Legal" title="Legal & privacy" description="Our terms, privacy notice, refund rules and how to raise a grievance — with every past version." />
      <LegalView />
    </div>
  );
}

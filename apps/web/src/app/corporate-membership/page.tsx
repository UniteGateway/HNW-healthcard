import type { Metadata } from 'next';
import { BarChart3, Building2, Gift, HeartPulse, Lock, Users } from 'lucide-react';
import { IMG, PageHero } from '@/components/visuals';
import { EnquiryForm } from '@/components/site-ui';
import { LinkButton } from '@/components/link-button';
import { FeatureGrid, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Corporate membership — HNW' };

export default function CorporateMembership() {
  return (
    <div>
      <PageHero image={IMG.familyGenerations} priority eyebrow="For employers" title="Corporate membership" description="HNW cards for your employees and their families, managed from one HR dashboard, with clear per-card pricing." />
      <Section>
        <FeatureGrid items={[
          { icon: Users, title: 'Cards for teams and families', text: 'Enrol employees in bulk; Gold and Platinum cards include family seats.' },
          { icon: HeartPulse, title: 'Health benefits that are live', text: 'OPD, teleconsultation and lab benefits wherever a partner agreement covers your offices.' },
          { icon: BarChart3, title: 'Aggregate reports only', text: 'HR sees enrolment and benefit use in totals. No employee’s health records are ever shown to the employer.' },
          { icon: Gift, title: 'Gifting', text: 'Give cards as rewards or on joining. Employees activate them in their own accounts.' },
          { icon: Lock, title: 'Privacy by design', text: 'Medical records stay with the employee and are shared only with their consent.' },
          { icon: Building2, title: 'One invoice', text: 'Consolidated GST invoices for every purchase.' },
        ]} />
      </Section>
      <Section tone="soft" eyebrow="Get a quote" title="Tell us about your organisation" description="Ready to start? Register your company and buy memberships from the corporate dashboard. For large teams or custom pricing, leave your details and our team will contact you.">
        <div className="mb-6 flex flex-wrap gap-3"><LinkButton href="/portal/corporate" variant="accent">Open HNW for companies</LinkButton></div>
        <div className="max-w-3xl rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/60 sm:p-8">
          <EnquiryForm kind="CORPORATE" submitLabel="Request a quote" messageLabel="Anything we should know? (locations, timelines)" />
        </div>
      </Section>
    </div>
  );
}

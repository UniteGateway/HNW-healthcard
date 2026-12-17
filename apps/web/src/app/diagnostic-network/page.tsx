import type { Metadata } from 'next';
import { LinkButton } from '@/components/link-button';
import { NetworkStats, PartnerDirectory } from '@/components/network-ui';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Diagnostic network — HNW' };

export default function DiagnosticNetwork() {
  return (
    <div>
      <PageHero image={IMG.labs} priority eyebrow="Our network" title="Diagnostic network" description="Licensed labs and imaging centres, with accreditation checked where it applies. Open a lab to see its tests, prices and home collection." />
      <Section><NetworkStats /></Section>
      <Section tone="soft" title="Find a lab" description="Imaging such as MRI and CT needs a doctor’s order; labs ask for it when you book."><PartnerDirectory type="DIAGNOSTIC_LAB" noun="labs" /></Section>
      <CtaBand title="Book a test" text="Choose a lab, pick a slot or home collection, and get your report in your medical vault.">
        <LinkButton href="/diagnostics" variant="accent">Book a lab test</LinkButton>
        <LinkButton href="/partner/register" variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">Register your lab</LinkButton>
      </CtaBand>
    </div>
  );
}

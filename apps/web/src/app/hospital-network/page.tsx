import type { Metadata } from 'next';
import { LinkButton } from '@/components/link-button';
import { EmergencyNotice } from '@/components/notices';
import { NetworkStats, PartnerDirectory } from '@/components/network-ui';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Hospital network — HNW' };

export default function HospitalNetwork() {
  return (
    <div>
      <PageHero image={IMG.hospital} priority eyebrow="Our network" title="Hospital network" description="Every hospital here holds a valid clinical establishment licence and has been checked by HNW. Open a hospital to see departments, doctors and OPD slots." />
      <Section><NetworkStats /></Section>
      <Section tone="soft" title="Find a hospital"><PartnerDirectory type="HOSPITAL" noun="hospitals" /></Section>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6"><EmergencyNotice /></div>
      <CtaBand title="Run a hospital?" text="Join the network to offer OPD slots, beds and theatres to members and other hospitals.">
        <LinkButton href="/partner/register" variant="accent">Become a partner</LinkButton>
      </CtaBand>
    </div>
  );
}

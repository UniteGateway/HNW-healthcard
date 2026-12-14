import type { Metadata } from 'next';
import { LinkButton } from '@/components/link-button';
import { DoctorDirectory, NetworkStats } from '@/components/network-ui';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Doctor network — HNW' };

export default function DoctorNetwork() {
  return (
    <div>
      <PageHero image={IMG.doctor} priority eyebrow="Our network" title="Doctor network" description="Doctors with a verified medical council registration, working at verified hospitals and clinics. Many also consult online." />
      <Section><NetworkStats /></Section>
      <Section tone="soft" title="Find a doctor"><DoctorDirectory /></Section>
      <CtaBand title="Are you a doctor?" text="Consult online or in person through a verified hospital or clinic. Your pay never depends on prescriptions or referrals.">
        <LinkButton href="/partner/register" variant="accent">Join as a partner</LinkButton>
        <LinkButton href="/telemedicine" variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">Talk to a doctor online</LinkButton>
      </CtaBand>
    </div>
  );
}

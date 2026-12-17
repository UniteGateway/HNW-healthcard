import type { Metadata } from 'next';
import { Baby, BedDouble, Building2, Droplet, HeartPulse, Microscope, Pill, Stethoscope, Video } from 'lucide-react';
import { LinkButton } from '@/components/link-button';
import { EmergencyNotice } from '@/components/notices';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, FeatureGrid, ImageSplit, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Health solutions — HNW' };

export default function HealthSolutions() {
  return (
    <div>
      <PageHero image={IMG.doctorClinic} priority eyebrow="Health solutions" title="Care from verified providers, in person and online" description="Book OPD visits, talk to a doctor online, get tests done at a lab or at home, and keep every report in one secure place." />
      <Section>
        <FeatureGrid items={[
          { icon: Building2, title: 'Hospitals & OPD', text: 'Find verified hospitals, see OPD slots by department and doctor, and check in with your card’s QR code.', href: '/hospitals', status: 'live' },
          { icon: Video, title: 'Telemedicine', text: 'See which doctors are online now, join a queue or book a time, and get notes and prescriptions where appropriate.', href: '/telemedicine', status: 'live' },
          { icon: Microscope, title: 'Labs & diagnostics', text: 'Book tests at a lab or with home sample collection. Imaging such as MRI or CT needs a doctor’s order.', href: '/diagnostics', status: 'live' },
          { icon: HeartPulse, title: 'Medical records vault', text: 'Reports, summaries and uploads in one encrypted vault. Share with a doctor for up to 90 days and withdraw any time.', href: '/diagnostics/records', status: 'live' },
          { icon: BedDouble, title: 'Infrastructure marketplace', text: 'Hospitals and eligible members can request operation theatres, beds, clinical staff and equipment from verified owners.', href: '/marketplace', status: 'live' },
          { icon: Pill, title: 'Pharmacy', text: 'Medicines from licensed pharmacies, with prescription checks as the law requires.', href: '/pharmacy', status: 'live' },
          { icon: Droplet, title: 'Blood bank network', text: 'Availability from licensed blood banks and a donor programme.', href: '/blood-bank', status: 'soon' },
          { icon: Baby, title: 'BSquare for children', text: 'Growth tracking and screenings with parental consent, reviewed by professionals.', href: '/bsquare', status: 'soon' },
          { icon: Stethoscope, title: 'Doctor network', text: 'Browse verified doctors by specialty and city, with their hospital and online availability.', href: '/doctor-network', status: 'live' },
        ]} />
      </Section>
      <Section tone="soft">
        <ImageSplit image={IMG.doctorConsult} eyebrow="Membership benefits" title="Benefits that are real where you live" reverse
          bullets={['Free OPD consultations and teleconsultations on eligible plans', 'Included lab tests, within the limits shown on your card', 'Family members can share benefits on Gold and Platinum', 'Proposed benefits such as free MRI/CT stay off until a partner signs']}
          action={<LinkButton href="/membership-benefits" variant="accent">See membership benefits</LinkButton>}>
          <p>Every benefit on your card is backed by a partner agreement in your city. Where none exists, the benefit is simply not shown.</p>
        </ImageSplit>
      </Section>
      <div className="mx-auto max-w-7xl px-4 pb-10 sm:px-6"><EmergencyNotice /></div>
      <CtaBand title="Find care near you" text="Search hospitals, online doctors and labs. Booking needs a free account.">
        <LinkButton href="/hospitals" variant="accent">Find a hospital</LinkButton>
        <LinkButton href="/telemedicine" variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">Talk to a doctor online</LinkButton>
      </CtaBand>
    </div>
  );
}

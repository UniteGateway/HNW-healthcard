import type { Metadata } from 'next';
import { CalendarCheck, CreditCard, FileHeart, QrCode, Search, UserPlus } from 'lucide-react';
import { LinkButton } from '@/components/link-button';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, ImageSplit, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'How HNW works' };

const STEPS = [
  { icon: UserPlus, t: 'Create your account', d: 'Sign up with your mobile number and email, add your address and, if you like, your family.' },
  { icon: CreditCard, t: 'Choose a membership', d: 'Compare Oxygen, Silver, Gold and Platinum. Benefits shown are the ones live in your city.' },
  { icon: QrCode, t: 'Get your digital card', d: 'Your card is ready as soon as payment succeeds. A printed card can follow by courier.' },
  { icon: Search, t: 'Find care', d: 'Search verified hospitals, online doctors and labs. See fees, timings and preparation steps up front.' },
  { icon: CalendarCheck, t: 'Book and check in', d: 'Book an OPD slot, a teleconsultation or a lab test. Show your QR code at the partner to check in.' },
  { icon: FileHeart, t: 'Keep your records', d: 'Reports and summaries land in your medical vault. Share them with a doctor for a set time, and withdraw any time.' },
];

export default function HowItWorks() {
  return (
    <div>
      <PageHero image={IMG.heroFamily} priority eyebrow="How HNW works" title="From sign-up to care in six steps" description="One account for the whole family, one card at every partner, and records you control." />
      <Section>
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.t} className="relative rounded-2xl bg-white p-6 shadow-card ring-1 ring-navy-100/60">
              <span className="absolute right-5 top-5 text-4xl font-bold text-navy-50" aria-hidden>{i + 1}</span>
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-navy text-white [&_svg]:h-5 [&_svg]:w-5" aria-hidden><s.icon /></span>
              <h2 className="mt-4 font-semibold text-navy"><span className="sr-only">Step {i + 1}: </span>{s.t}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{s.d}</p>
            </li>
          ))}
        </ol>
      </Section>
      <Section tone="soft">
        <ImageSplit image={IMG.hospital} eyebrow="For hospitals, labs and doctors" title="How partners join"
          bullets={['Register the organisation and upload licence details', 'HNW checks registrations and licences before going live', 'List OPD slots, tests, teleconsultation hours or rentable resources', 'Get paid through transparent settlements, with every fee shown']}
          action={<><LinkButton href="/partner/register" variant="accent">Become a partner</LinkButton><LinkButton href="/partner-categories" variant="secondary">Partner categories</LinkButton></>}>
          <p>Partners keep full responsibility for clinical decisions. HNW handles discovery, booking, payments and records sharing with the member’s consent.</p>
        </ImageSplit>
      </Section>
      <CtaBand title="Ready to start?" text="Creating an account is free. Membership is optional and can be bought any time.">
        <LinkButton href="/register" variant="accent">Create an account</LinkButton>
        <LinkButton href="/faq" variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">Read the FAQ</LinkButton>
      </CtaBand>
    </div>
  );
}

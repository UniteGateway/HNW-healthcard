import type { Metadata } from 'next';
import { Baby, Building2, Droplet, Factory, FlaskConical, Landmark, Pill, School, ShoppingBag, Stethoscope, UserCog, Users, Handshake, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { LinkButton } from '@/components/link-button';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Partner categories — HNW' };

const CATS: Array<{ icon: typeof Baby; t: string; d: string; need: string; live: boolean; href?: string }> = [
  { icon: Building2, t: 'Hospitals', d: 'OPD, beds, operation theatres and teleconsultation.', need: 'Clinical establishment licence, fire NOC, biomedical waste authorisation', live: true },
  { icon: FlaskConical, t: 'Diagnostic labs', d: 'Tests, home collection, imaging and equipment capacity.', need: 'Lab licence; NABL accreditation where applicable; AERB for imaging', live: true },
  { icon: Stethoscope, t: 'Doctors & clinics', d: 'Consultations in person and online.', need: 'State or national medical council registration', live: true },
  { icon: UserCog, t: 'Staffing agencies', d: 'Nurses, technicians and clinical staff for hospitals.', need: 'Business registration and each professional’s registration', live: true },
  { icon: Factory, t: 'Equipment owners', d: 'Rent scanners, ventilators and other equipment.', need: 'Ownership, maintenance and calibration records', live: true },
  { icon: Pill, t: 'Pharmacies', d: 'Medicines with prescription checks and delivery.', need: 'Drug licence and registered pharmacist', live: true },
  { icon: Droplet, t: 'Blood banks', d: 'Availability, requests and donor drives.', need: 'Blood bank licence under the Drugs and Cosmetics Rules', live: true },
  { icon: ShoppingBag, t: 'HNWmart sellers', d: 'Health, nutrition and lifestyle products.', need: 'Business and GST registration', live: true },
  { icon: Landmark, t: 'Banks, NBFCs & insurers', d: 'Loans, insurance and investments.', need: 'RBI, IRDAI or SEBI licence as applicable', live: true },
  { icon: Users, t: 'Corporates', d: 'Memberships for employees and families.', need: 'Company details and a signed agreement', live: true },
  { icon: School, t: 'Schools', d: 'Health camps and screenings with parental consent.', need: 'School registration and safeguarding policy', live: true },
  { icon: Handshake, t: 'Sales partners & agents', d: 'Sell HNW cards and earn a clear, single-level commission.', need: 'Verified mobile, PAN and the code of conduct', live: true, href: '/agents' },
  { icon: Baby, t: 'Health kiosks', d: 'Franchise kiosks for vitals and memberships.', need: 'Operator agreement and calibrated devices', live: true },
];

export default function PartnerCategories() {
  return (
    <div>
      <PageHero image={IMG.hospital} priority eyebrow="Partners" title="Who can partner with HNW" description="Every partner is verified before going live. Here is what each category offers and what we check." />
      <Section>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CATS.map((c) => (
            <div key={c.t} className="flex h-full flex-col rounded-[22px] bg-white p-5 shadow-card ring-1 ring-black/[0.04]">
              <div className="flex items-start justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-50 text-orange-600 [&_svg]:h-5 [&_svg]:w-5" aria-hidden><c.icon /></span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${c.live ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{c.live ? 'Open for registration' : 'Coming soon'}</span>
              </div>
              <h2 className="mt-4 font-semibold text-navy">{c.t}</h2>
              <p className="mt-1 text-sm text-slate-600">{c.d}</p>
              <p className="mt-3 flex-1 text-xs text-slate-500"><span className="font-medium text-slate-600">We check: </span>{c.need}</p>
              <Link href={c.href ?? '/partner/register'} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-orange-600 hover:underline">{c.href ? 'Learn more and apply' : 'Register'}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
            </div>
          ))}
        </div>
      </Section>
      <CtaBand title="Ready to join?" text="Registration takes about ten minutes. Our team reviews your documents before you go live.">
        <LinkButton href="/partner/register" variant="accent">Become a partner</LinkButton>
        <LinkButton href="/contact-us?topic=PARTNERSHIP" variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">Ask a question</LinkButton>
      </CtaBand>
    </div>
  );
}

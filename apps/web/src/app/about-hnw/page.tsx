import type { Metadata } from 'next';
import { BadgeCheck, Eye, HeartHandshake, Lock, Scale, ShieldCheck } from 'lucide-react';
import { LinkButton } from '@/components/link-button';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, FeatureGrid, ImageSplit, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'About HNW — Health & Wealth' };

export default function About() {
  return (
    <div>
      <PageHero size="lg" priority image={IMG.familyGenerations} eyebrow="About HNW" title="One card for health and wealth, built around families"
        description="HNW brings verified hospitals, doctors, labs and licensed financial partners into one membership, so families can find care, keep records and plan ahead in one place." />
      <Section>
        <ImageSplit image={IMG.familyHome} eyebrow="Why we exist" title="Healthcare in India is excellent, but scattered"
          bullets={['One membership card that works across partner hospitals, labs and doctors', 'Medical records the family controls, shared only with consent', 'Clear prices, benefits that are only shown when a partner has signed for them', 'Money matters handled only by licensed banks, NBFCs and insurers']}>
          <p>Families juggle separate apps for appointments, reports, pharmacies and insurance. Records get lost, costs are unclear, and it is hard to know which provider is properly licensed.</p>
          <p>HNW is a membership and marketplace platform. We verify partners and make booking, records and benefits simple. Care is always provided by the independent professionals and hospitals you choose.</p>
        </ImageSplit>
      </Section>
      <Section tone="soft" eyebrow="What we stand for" title="Our principles" description="These rules are built into the product, not just written on a page.">
        <FeatureGrid items={[
          { icon: BadgeCheck, title: 'Verified partners only', text: 'Hospitals, labs and doctors show valid licences and registrations before they go live, and expiries are tracked.' },
          { icon: Lock, title: 'Your records, your consent', text: 'Medical records are encrypted. Doctors see them only when you share, for a limited time, and every view is shown to you.' },
          { icon: Eye, title: 'Honest benefits', text: 'A benefit appears on your card only when a signed partner agreement supports it in your city. Proposed benefits stay switched off.' },
          { icon: Scale, title: 'Licensed financial partners', text: 'Loans, insurance and investments are offered only by regulated partners. HNW is not a bank, lender or insurer.' },
          { icon: HeartHandshake, title: 'Doctors decide care', text: 'Doctor pay on HNW never depends on prescriptions or referrals. AI tools support professionals and never replace them.' },
          { icon: ShieldCheck, title: 'Not an emergency service', text: 'Bed and theatre availability is never guaranteed. In an emergency, call 112, or 108 for an ambulance.' },
        ]} />
      </Section>
      <Section eyebrow="Where we are" title="Starting in India, growing city by city" description="HNW starts in Maharashtra and expands as partner agreements are signed in each city. This demo uses fictional sample partners and data.">
        <div className="grid gap-4 sm:grid-cols-3">
          {[['Members', 'Families and individuals with an HNW card'], ['Partners', 'Hospitals, labs, doctors, agencies and equipment owners'], ['Licensed partners', 'Banks, NBFCs and insurers for regulated products']].map(([t, d]) => (
            <div key={t} className="rounded-2xl bg-white p-5 ring-1 ring-navy-100/60"><p className="font-semibold text-navy">{t}</p><p className="mt-1 text-sm text-slate-600">{d}</p></div>
          ))}
        </div>
      </Section>
      <CtaBand title="See how membership works" text="Compare cards, check the benefits in your city, and join in a few minutes.">
        <LinkButton href="/how-hnw-works" variant="accent">How HNW works</LinkButton>
        <LinkButton href="/membership-comparison" variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">Compare cards</LinkButton>
      </CtaBand>
    </div>
  );
}

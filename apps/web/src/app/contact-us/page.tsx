'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Building2, Headphones, Mail, Phone, ShieldAlert } from 'lucide-react';
import { IMG, PageHero } from '@/components/visuals';
import { EnquiryForm } from '@/components/site-ui';
import { Section } from '@/components/site-blocks';

function Form() {
  const topic = useSearchParams().get('topic');
  return <EnquiryForm key={topic ?? ''} kind="CONTACT" initialTopic={topic} submitLabel="Send message" />;
}

export default function ContactUs() {
  return (
    <div>
      <PageHero image={IMG.telemedicine} priority eyebrow="Contact" title="Contact HNW" description="Questions about membership, partnering or the press. We reply by email, usually within two working days." />
      <Section>
        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <div className="rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/60 sm:p-8">
            <h2 className="text-xl font-bold text-navy">Send us a message</h2>
            <div className="mt-5"><Suspense><Form /></Suspense></div>
          </div>
          <aside className="space-y-4">
            <div className="rounded-2xl bg-red-50 p-5 ring-1 ring-red-200">
              <p className="flex items-center gap-2 font-semibold text-red-900"><ShieldAlert className="h-5 w-5" aria-hidden />Medical emergency?</p>
              <p className="mt-1 text-sm text-red-900">Don’t use this form. Call <a href="tel:112" className="font-semibold underline">112</a>, or <a href="tel:108" className="font-semibold underline">108</a> for an ambulance.</p>
            </div>
            {[
              { icon: Headphones, t: 'Members', d: 'Raise a support request or chat from your account for bookings, cards and refunds.', href: '/support', l: 'Help centre' },
              { icon: ShieldAlert, t: 'Grievances', d: 'Complaints are acknowledged within 48 hours and resolved within 30 days.', href: '/support/grievance-tracker', l: 'Raise a grievance' },
              { icon: Building2, t: 'Partners', d: 'Hospitals, labs, doctors and agencies can register online.', href: '/partner/register', l: 'Become a partner' },
            ].map((c) => (
              <div key={c.t} className="rounded-2xl bg-white p-5 ring-1 ring-navy-100/60">
                <p className="flex items-center gap-2 font-semibold text-navy"><c.icon className="h-5 w-5 text-orange" aria-hidden />{c.t}</p>
                <p className="mt-1 text-sm text-slate-600">{c.d}</p>
                <Link href={c.href} className="mt-2 inline-block text-sm font-medium text-orange-600 hover:underline">{c.l} →</Link>
              </div>
            ))}
            <div className="rounded-2xl bg-soft p-5 text-sm text-slate-600">
              <p className="flex items-center gap-2"><Mail className="h-4 w-4" aria-hidden />hello@hnw.one <span className="text-xs">(placeholder)</span></p>
              <p className="mt-1 flex items-center gap-2"><Phone className="h-4 w-4" aria-hidden />Phone line to be announced</p>
            </div>
          </aside>
        </div>
      </Section>
    </div>
  );
}

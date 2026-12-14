import type { Metadata } from 'next';
import Link from 'next/link';
import { Notice } from '@hnw/ui';
import { ENQUIRY_RETENTION_DAYS } from '@hnw/validation';
import { IMG, PageHero } from '@/components/visuals';

export const metadata: Metadata = { title: 'Legal & privacy — HNW' };

const DOCS: Array<{ id: string; title: string; body: Array<string | string[]> }> = [
  { id: 'terms', title: 'Terms of use', body: [
    'HNW is a membership and marketplace platform. It connects members with independent, verified hospitals, doctors, labs and other partners, and with licensed financial institutions.',
    'Clinical care is provided by the partner you choose, who is responsible for clinical decisions. HNW does not practise medicine and does not guarantee any outcome, availability or bed.',
    'You must give accurate information, keep your sign-in details safe, and use the platform lawfully. We may suspend accounts that misuse the platform, after telling you why.',
  ] },
  { id: 'privacy', title: 'Privacy notice', body: [
    'We follow India’s Digital Personal Data Protection Act, 2023. HNW is the data fiduciary for your account data. Partners are responsible for the clinical records they create.',
    ['What we collect: your account details, membership, bookings and payments, and the records you or your providers add.', 'Why: to provide membership, bookings, records and support, and to meet legal duties. Marketing only with your consent, which you can withdraw in Settings.', 'Health records are encrypted. Providers see them only when you share, for up to 90 days; every view is shown in your consent history. HNW staff cannot read them.', 'We never share health data with employers, advertisers, banks, lenders or insurers without your explicit consent for a specific purpose.', `Website enquiries are kept for ${ENQUIRY_RETENTION_DAYS} days and then deleted.`],
    'Your rights: see, correct, export or delete your data, withdraw consent, and nominate someone to act for you. Use the Privacy dashboard or contact the Grievance Officer.',
  ] },
  { id: 'refunds', title: 'Cancellation and refunds', body: [
    'The cancellation rules for each service are shown before you pay. Refunds go back to the original payment method.',
    ['OPD visits: fees are paid at the hospital. A free consultation used from your membership is returned if you cancel at least 2 hours before.', 'Teleconsultations: refunded in full if the doctor declines, does not start the call, or the request expires.', 'Lab tests: refunded in full if you cancel before the sample is collected.', 'Infrastructure marketplace: refunds follow the provider’s cancellation policy shown on the listing and in the service agreement.'],
  ] },
  { id: 'grievance', title: 'Grievance redressal', body: [
    'Complaints are acknowledged within 48 hours and resolved within 30 days, as required by the Consumer Protection (E-Commerce) Rules, 2020 and the IT Rules, 2021.',
    'Grievance Officer: to be appointed before launch (name, designation and contact details will appear here).',
  ] },
  { id: 'disclaimers', title: 'Medical and financial disclaimers', body: [
    'HNW is not an emergency service. In an emergency call 112, or 108 for an ambulance.',
    'Content on HNW, including articles and AI-assisted summaries, is general information, not medical advice. Always follow your doctor’s advice.',
    'HNW is not a bank, lender, insurer or investment adviser. Regulated products are offered by licensed partners under their own terms. Nothing on HNW is financial advice.',
    'Proposed benefits, including free MRI/CT, pharmacy discounts, express delivery and the insurance incentive linked to HNWmart purchases, are not offered until partners and, where required, licensed insurers approve them.',
  ] },
];

export default function Legal() {
  return (
    <div>
      <PageHero size="sm" image={IMG.familyGenerations} eyebrow="Legal" title="Legal & privacy" description="Our terms, privacy notice, refund rules and how to raise a grievance." />
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Legal documents" className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex flex-wrap gap-2 text-sm lg:flex-col lg:gap-1">{DOCS.map((d) => <li key={d.id}><a href={`#${d.id}`} className="block rounded-lg px-3 py-1.5 text-slate-600 ring-1 ring-navy-100 hover:bg-soft hover:text-navy lg:ring-0">{d.title}</a></li>)}</ul>
        </nav>
        <div className="max-w-3xl space-y-12">
          <Notice tone="warning" title="Draft for legal review">These documents are drafts written for the demo. They must be reviewed by a lawyer before launch and are not a binding agreement.</Notice>
          {DOCS.map((d) => (
            <section key={d.id} id={d.id} className="scroll-mt-24">
              <h2 className="text-2xl font-bold tracking-tight text-navy">{d.title}</h2>
              <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-slate-700">
                {d.body.map((b, i) => (Array.isArray(b) ? <ul key={i} className="list-disc space-y-2 pl-5">{b.map((x) => <li key={x}>{x}</li>)}</ul> : <p key={i}>{b}</p>))}
              </div>
              {d.id === 'privacy' && <p className="mt-4 text-sm"><Link href="/support/privacy-dashboard" className="font-medium text-navy underline">Open your privacy dashboard</Link></p>}
              {d.id === 'grievance' && <p className="mt-4 text-sm"><Link href="/support/grievance-tracker" className="font-medium text-navy underline">Raise or track a grievance</Link></p>}
            </section>
          ))}
          <p className="text-xs text-slate-500">Last updated: draft, December 2026.</p>
        </div>
      </div>
    </div>
  );
}

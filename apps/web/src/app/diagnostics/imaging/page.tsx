'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileText, ScanLine, ShieldAlert, Stethoscope } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import type { LabHit } from '@/lib/labs';
import { LabCard } from '@/components/lab-ui';
import { IMG, PageHero } from '@/components/visuals';

export default function ImagingBooking() {
  const labs = useQuery({ queryKey: ['labs', 'search', 'imaging'], queryFn: () => api<LabHit[]>('/labs?category=IMAGING') });
  return (
    <>
      <PageHero image={IMG.ct} eyebrow="MRI, CT, X-ray & ultrasound" title="Book a scan your doctor has asked for" description="MRI, CT, X-ray and mammography are done only against a doctor’s prescription or referral. The imaging centre checks it before your appointment." />
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        <section className="grid gap-4 md:grid-cols-3">
          {[
            { icon: Stethoscope, title: '1. See a doctor', text: 'Your doctor decides whether a scan is needed and which one. Consult online if you need advice.', href: '/telemedicine', cta: 'Consult a doctor' },
            { icon: FileText, title: '2. Keep the prescription', text: 'Use an HNW e-prescription, or upload a paper prescription to your medical records.', href: '/diagnostics/records/upload?kind=PRESCRIPTION', cta: 'Upload prescription' },
            { icon: ScanLine, title: '3. Book the scan', text: 'Choose a centre and time. The centre confirms after checking your prescription; if it cannot accept it, you are refunded in full.', href: '#centres', cta: 'Choose a centre' },
          ].map((s) => (
            <div key={s.title} className="rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/60">
              <s.icon className="h-6 w-6 text-orange" aria-hidden />
              <h2 className="mt-3 font-semibold text-navy">{s.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{s.text}</p>
              <Link href={s.href} className="mt-3 inline-block text-sm font-semibold text-orange-600 hover:underline">{s.cta} →</Link>
            </div>
          ))}
        </section>
        <div className="flex gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200"><ShieldAlert className="h-5 w-5 shrink-0" /><p>Tell the centre about pacemakers, metal implants, pregnancy, kidney disease or past reactions to contrast. Free MRI/CT is a proposed membership benefit and is <strong>not available</strong> until a signed imaging partner agreement is in place.</p></div>
        <section id="centres">
          <h2 className="mb-3 text-xl font-semibold text-navy">Imaging centres</h2>
          {labs.isLoading ? <LoadingBlock rows={4} /> : labs.error ? <ErrorState error={labs.error} onRetry={() => labs.refetch()} /> : !labs.data!.length ? <EmptyState icon={<ScanLine className="h-8 w-8" />} title="No imaging centres yet" /> : <div className="grid gap-4 lg:grid-cols-2">{labs.data!.map((l) => <LabCard key={l.id} l={l} />)}</div>}
        </section>
        <Link href="/diagnostics/tests?category=IMAGING" className={buttonClass({ variant: 'secondary' })}>Compare scan prices</Link>
      </div>
    </>
  );
}

'use client';
import Link from 'next/link';
import { BedDouble, Search } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { EmergencyNotice, MyStays } from '@/components/stay-ui';

export default function BedRequestPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Hospital stay</p>
      <h1 className="text-3xl font-bold tracking-tight text-navy">Request a hospital bed</h1>
      <p className="mb-6 mt-1 text-sm text-slate-600">Book a planned bed with a hospital that offers beds to members. The hospital checks a bed is really free before it confirms — a listing alone never guarantees one.</p>
      <div className="space-y-6">
        <EmergencyNotice />
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader title="Book a bed" description="Search beds by city and type, see prices and the cancellation rules, then send a request." />
            <CardBody><Link href="/marketplace/search?vertical=HOSPITAL_BED" className="inline-flex items-center gap-2 rounded-xl bg-orange px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600"><Search className="h-4 w-4" /> Find a bed</Link></CardBody>
          </Card>
          <Card>
            <CardHeader title="Not sure which bed you need?" description="Ask a hospital to plan the whole stay — date, estimate and instructions." />
            <CardBody><Link href="/hospitals/admission-assistance" className="inline-flex items-center rounded-xl bg-white px-4 py-2 text-sm font-semibold text-navy ring-1 ring-navy-100 hover:ring-navy-300">Get admission help</Link></CardBody>
          </Card>
        </div>
        <ol className="grid gap-3 text-sm sm:grid-cols-4">
          {['You request a bed and share the patient’s details (encrypted).', 'The hospital verifies a bed is free and approves; you sign and pay the advance.', 'The hospital re-checks the bed and confirms admission.', 'Your stay opens here: checklist, bill, insurance and discharge summary.'].map((t, i) => (
            <li key={i} className="rounded-2xl bg-white p-3 ring-1 ring-navy-100"><span className="font-semibold text-orange">{i + 1}.</span> {t}</li>
          ))}
        </ol>
        <section>
          <h2 className="mb-3 text-lg font-semibold text-navy">Stays from your bed bookings</h2>
          <RequireAuth>{() => <MyStays page="/hospitals/admission-assistance" filter={(r) => r.source === 'BED_BOOKING'} empty={<EmptyState icon={<BedDouble className="h-8 w-8" />} title="No confirmed bed bookings" description="When a hospital confirms your bed, the stay appears here. Requests still waiting are under My bookings." action={<Link className="text-sm font-medium text-orange-600 underline" href="/marketplace/bookings">My bookings</Link>} />} />}</RequireAuth>
        </section>
      </div>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { FileText, Printer } from 'lucide-react';
import { Button, EmptyState } from '@hnw/ui';
import { StayPage } from '@/components/stay-page';
import { DischargeView, MyStays } from '@/components/stay-ui';

export default function DischargeSummaryPage() {
  return (
    <StayPage
      title="Discharge summary"
      description="Written and signed by the treating hospital’s doctor. A copy is saved in your medical records."
      page="/hospitals/discharge-summary"
      list={<MyStays page="/hospitals/discharge-summary" filter={(r) => !!r.dischargedAt} empty={<EmptyState icon={<FileText className="h-8 w-8" />} title="No discharge summaries yet" description="When a hospital discharges you from a stay booked through HNW, its summary appears here." />} />}
      render={(s) => s.discharge ? (
        <div className="space-y-3">
          <div className="flex flex-wrap justify-end gap-2 print:hidden">
            {s.medicalRecordId && <Link href={`/diagnostics/records/${s.medicalRecordId}`} className="inline-flex items-center rounded-xl bg-white px-3 py-2 text-sm font-semibold text-navy ring-1 ring-navy-100">Open in medical records</Link>}
            <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" /> Print</Button>
          </div>
          <DischargeView d={s.discharge} hospital={s.hospital?.displayName ?? ''} patient={s.patient} />
        </div>
      ) : <EmptyState icon={<FileText className="h-8 w-8" />} title="Not discharged yet" description="The summary appears when the hospital discharges the patient." />}
    />
  );
}

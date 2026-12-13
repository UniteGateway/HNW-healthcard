'use client';
import Link from 'next/link';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, FolderLock, Printer, Share2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import type { LabReportView } from '@/lib/labs';
import { ClinicalNotice, ResultTables } from '@/components/lab-ui';

function Inner({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['labs', 'report', id], queryFn: () => api<LabReportView>(`/diagnostics/bookings/${id}/report`) });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data!;
  const abnormal = r.tests.flatMap((t) => t.rows).filter((x) => x.flag === 'HIGH' || x.flag === 'LOW');
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/diagnostics/bookings" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy"><ArrowLeft className="h-4 w-4" /> My bookings</Link>
        <div className="flex flex-wrap gap-2">
          {r.fileId && <a href={`/api/diagnostics/bookings/${r.bookingId}/report/file`} target="_blank" rel="noreferrer" className={buttonClass({ variant: 'secondary', size: 'sm' })}><Download className="h-4 w-4" /> Lab PDF</a>}
          <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
          <Link href={`/diagnostics/records/share${r.recordId ? `?record=${r.recordId}` : ''}`} className={buttonClass({ variant: 'accent', size: 'sm' })}><Share2 className="h-4 w-4" /> Share with a doctor</Link>
        </div>
      </div>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 bg-navy p-6 text-white">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">Laboratory report</p>
            <h1 className="mt-1 text-2xl font-bold">{r.lab.displayName}</h1>
            <p className="text-sm text-white/70">{r.lab.addressLine}, {r.lab.city} · {r.lab.contactPhone}</p>
          </div>
          <div className="text-right text-sm text-white/80"><p className="font-mono">{r.code}</p>{r.isDemo && <Badge className="mt-1">Sample report</Badge>}</div>
        </div>
        <CardBody className="space-y-6">
          <dl className="grid gap-4 text-sm sm:grid-cols-4">
            <div><dt className="text-xs uppercase tracking-wide text-slate-500">Patient</dt><dd className="font-semibold text-navy">{r.patient.name}</dd></div>
            <div><dt className="text-xs uppercase tracking-wide text-slate-500">Age / sex</dt><dd className="text-navy">{r.patient.age} yrs · {r.patient.sex.toLowerCase()}</dd></div>
            <div><dt className="text-xs uppercase tracking-wide text-slate-500">Collected</dt><dd className="text-navy">{fmtDateTime(r.collectedAt)}</dd></div>
            <div><dt className="text-xs uppercase tracking-wide text-slate-500">Reported</dt><dd className="text-navy">{fmtDateTime(r.releasedAt)}</dd></div>
          </dl>
          {abnormal.length > 0 && <div className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-900 ring-1 ring-rose-200"><span className="font-semibold">{abnormal.length} result{abnormal.length > 1 ? 's are' : ' is'} outside the reference range:</span> {abnormal.map((a) => a.name).join(', ')}. Please discuss with a doctor.</div>}
          <ResultTables tests={r.tests} />
          {r.impression && <div><h2 className="mb-1 font-semibold text-navy">Impression</h2><p className="text-sm text-slate-700">{r.impression}</p></div>}
          <p className="border-t border-navy-50 pt-4 text-sm text-slate-600">Verified and released by <span className="font-semibold text-navy">{r.verifiedBy}</span></p>
        </CardBody>
      </Card>
      <div className="flex flex-wrap gap-3 print:hidden">
        <Link href="/diagnostics/trends" className="text-sm font-semibold text-orange-600 hover:underline">See trends over time →</Link>
        {r.recordId && <Link href={`/diagnostics/records/${r.recordId}`} className="flex items-center gap-1 text-sm font-semibold text-orange-600 hover:underline"><FolderLock className="h-4 w-4" /> Saved in your medical records</Link>}
      </div>
      <ClinicalNotice />
    </div>
  );
}
export default function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><RequireAuth>{() => <Inner id={id} />}</RequireAuth></div>;
}

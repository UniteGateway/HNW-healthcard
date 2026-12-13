'use client';
import Link from 'next/link';
import { Suspense, use, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, CheckCircle2, FileText, Home, MapPin, Phone, ScanLine, Building2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Modal, Notice, Textarea, buttonClass } from '@hnw/ui';
import { LAB_SLOT_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { fmtDateTime, formatINR } from '@/lib/format';
import type { LabBookingDetail } from '@/lib/labs';
import { LabBookingBadge, RxBadge, Timeline } from '@/components/lab-ui';

function Inner({ id }: { id: string }) {
  useRealtime();
  const fresh = useSearchParams().get('new') === '1';
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['labs', 'booking', id], queryFn: () => api<LabBookingDetail>(`/diagnostics/bookings/${id}`), refetchInterval: 15_000 });
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const cancel = useMutation({ mutationFn: () => api(`/diagnostics/bookings/${id}/cancel`, { body: { reason } }), onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ['labs'] }); } });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const b = q.data!;
  const Icon = b.kind === 'HOME_COLLECTION' ? Home : b.kind === 'IMAGING' ? ScanLine : Building2;
  return (
    <div className="space-y-6">
      <Link href="/diagnostics/bookings" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy"><ArrowLeft className="h-4 w-4" /> My bookings</Link>
      {fresh && b.status === 'BOOKED' && (
        <div className="flex items-start gap-3 rounded-3xl bg-emerald-50 p-5 text-emerald-900 ring-1 ring-emerald-200">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" />
          <div><p className="font-semibold">Booking confirmed — {b.code}</p><p className="text-sm">{b.rxStatus === 'PENDING' ? 'The lab will check your prescription and confirm. You will get a notification.' : 'We have sent the details to the lab. Please follow the preparation instructions.'}</p></div>
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">{b.items.map((i) => i.name).join(', ')}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600"><span className="font-mono text-xs">{b.code}</span><LabBookingBadge status={b.status} /><RxBadge status={b.rxStatus} />{b.covered && <Badge tone="gold">Membership benefit</Badge>}{b.isDemo && <Badge>Sample</Badge>}</p>
        </div>
        {b.hasReport && <Link href={`/diagnostics/reports/${b.id}`} className={buttonClass({ variant: 'accent' })}><FileText className="h-4 w-4" /> View report</Link>}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Sample tracking" />
            <CardBody><Timeline events={b.events} status={b.status} /></CardBody>
          </Card>
          {b.rxStatus === 'REJECTED' && <Notice tone="danger" title="Prescription not accepted">{b.rxNote}. Your payment has been refunded in full.</Notice>}
          {b.status === 'BOOKED' && (
            <Card>
              <CardHeader title="Before your test" action={<Link href={`/diagnostics/preparation?booking=${b.id}`} className="text-sm font-medium text-orange-600 hover:underline">Full instructions</Link>} />
              <CardBody className="space-y-2 text-sm">
                {b.tests.filter((t) => t.fastingHours || t.preparation).map((t) => <p key={t.id}><span className="font-semibold text-navy">{t.name}:</span> {t.fastingHours > 0 && `Fast for ${t.fastingHours} hours. `}{t.preparation}</p>)}
                {!b.tests.some((t) => t.fastingHours || t.preparation) && <p className="text-slate-600">No special preparation needed.</p>}
              </CardBody>
            </Card>
          )}
          {b.rx && (
            <Card>
              <CardHeader title="Prescription" />
              <CardBody className="space-y-1 text-sm text-slate-700">
                {b.rx.hnwRx && <p>HNW e-prescription <span className="font-mono">{b.rx.rxCode}</span> by {b.rx.hnwRx.doctor}</p>}
                {b.rxRecord && <p>From your records: <Link className="font-medium text-navy underline" href={`/diagnostics/records/${b.rxRecord.id}`}>{b.rxRecord.title}</Link></p>}
                {b.rx.referringDoctor && <p>Referring doctor: {b.rx.referringDoctor}</p>}
                {b.rx.clinicalReason && <p>Reason: {b.rx.clinicalReason}</p>}
              </CardBody>
            </Card>
          )}
        </div>
        <aside className="space-y-4">
          <Card>
            <CardBody className="space-y-3 text-sm">
              <p className="flex items-center gap-2 font-semibold text-navy"><Icon className="h-4 w-4 text-orange" />{LAB_SLOT_LABEL[b.kind]}</p>
              <p className="flex items-center gap-2 text-slate-700"><CalendarDays className="h-4 w-4 text-orange" />{fmtDateTime(b.slot.startsAt)}</p>
              {b.kind === 'HOME_COLLECTION' && b.patient?.address ? <p className="flex items-start gap-2 text-slate-700"><MapPin className="mt-0.5 h-4 w-4 text-orange" />{b.patient.address} {b.patient.pincode}</p> : <p className="flex items-start gap-2 text-slate-700"><MapPin className="mt-0.5 h-4 w-4 text-orange" />{b.lab.displayName}, {b.lab.addressLine}, {b.lab.city}</p>}
              <p className="flex items-center gap-2 text-slate-700"><Phone className="h-4 w-4 text-orange" /><a href={`tel:${b.lab.contactPhone}`} className="hover:underline">{b.lab.contactPhone}</a></p>
              {b.patient && <p className="border-t border-navy-50 pt-3 text-slate-600">Patient: {b.patient.patientName}, {b.patient.patientAge} yrs</p>}
              <div className="border-t border-navy-50 pt-3">
                {b.items.map((i) => <div key={i.id} className="flex justify-between"><span className="text-slate-600">{i.name}</span><span>{formatINR(i.pricePaise)}</span></div>)}
                <div className="mt-2 flex justify-between font-semibold text-navy"><span>Paid</span><span>{b.covered && b.feePaise === 0 ? 'Covered by membership' : formatINR(b.feePaise)}</span></div>
                {b.refunded && <p className="mt-1 text-xs text-emerald-700">Refunded in full</p>}
              </div>
              {b.canCancel && <Button variant="secondary" className="w-full" onClick={() => setOpen(true)}>Cancel booking</Button>}
              {b.status === 'BOOKED' && !b.canCancel && <p className="text-xs text-slate-500">Less than 2 hours to go — call the lab to change this booking.</p>}
            </CardBody>
          </Card>
        </aside>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Cancel this booking?" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Keep booking</Button><Button variant="danger" disabled={reason.trim().length < 3 || cancel.isPending} onClick={() => cancel.mutate()}>Cancel booking</Button></>}>
        <p className="mb-3 text-sm text-slate-600">You will get a full refund{b.covered ? ' and your membership benefit back' : ''}.</p>
        <Textarea aria-label="Reason" rows={3} placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        {cancel.error && <Notice tone="danger" className="mt-3">{(cancel.error as Error).message}</Notice>}
      </Modal>
    </div>
  );
}

export default function LabBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6"><Suspense fallback={<LoadingBlock rows={8} />}><RequireAuth>{() => <Inner id={id} />}</RequireAuth></Suspense></div>;
}

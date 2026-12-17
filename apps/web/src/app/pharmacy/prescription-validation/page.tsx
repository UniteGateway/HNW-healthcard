'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, Download, FileText, XCircle } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { PHARMACY_ORDER_STATUS_LABEL, type DrugSchedule } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, formatINR } from '@/lib/format';
import { RXR_LABEL, RXR_TONE, useMyRx, type Rx } from '@/lib/pharmacy';
import { AddToCart, PharmacyShell, ScheduleBadge } from '@/components/pharmacy-ui';

type Matches = { rx: Rx; lines: Array<{ prescribed: { name: string; strength?: string; dose: string; frequency: string; durationDays: number }; options: Array<{ medicine: { id: string; name: string; strength: string; packSize: string; schedule: DrugSchedule; manufacturer: string }; offers: Array<{ productId: string; pricePaise: number; mrpPaise: number; org: { id: string; displayName: string; city: string } }> }> }> };


function Detail({ id }: { id: string }) {
  const m = useQuery({ queryKey: ['pharmacy', 'rx', id, 'matches'], queryFn: () => api<Matches>(`/pharmacy/rx/${id}/matches`) });
  if (m.isLoading) return <LoadingBlock rows={5} />;
  if (m.error) return <ErrorState error={m.error} onRetry={() => m.refetch()} />;
  const { rx, lines } = m.data!;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px] [&>*]:min-w-0">
      <div className="space-y-6">
        <Card>
          <CardHeader title={`${rx.code} · ${rx.source === 'HNW_ERX' ? 'HNW e-prescription' : 'Uploaded prescription'}`} description={`Dr ${rx.doctorName.replace(/^Dr\.?\s*/i, '')}${rx.doctorRegNo ? ` (Reg. ${rx.doctorRegNo})` : ''} · ${fmtDate(rx.issuedOn)} · for ${rx.patientName}`} action={rx.expired ? <Badge tone="neutral">Expired</Badge> : <Badge tone="success">Valid</Badge>} />
          <CardBody className="space-y-3">
            {rx.hasFile && <a href={`/api/pharmacy/rx/${rx.id}/file`} target="_blank" rel="noreferrer" className={buttonClass({ variant: 'secondary', size: 'sm' })}><Download className="h-4 w-4" /> Open the file</a>}
            {rx.erx && <p className="text-sm text-slate-600">Valid until {fmtDate(rx.erx.validUntil)}{rx.erx.consultCode ? ` · from consultation ${rx.erx.consultCode}` : ''}</p>}
            {!rx.erx && <p className="text-sm text-slate-600">The pharmacist reads the medicines from your upload when you order. Uploaded prescriptions are accepted for up to 6 months from their date.</p>}
          </CardBody>
        </Card>
        {rx.erx && (
          <Card>
            <CardHeader title="Prescribed medicines" description="Brands HNW pharmacies stock for each line. The pharmacist confirms they match before dispensing." />
            <CardBody className="space-y-4">
              {lines.map((l, i) => (
                <div key={i} className="rounded-2xl bg-soft p-4">
                  <p className="font-semibold text-navy">{l.prescribed.name} {l.prescribed.strength}</p>
                  <p className="text-sm text-slate-600">{l.prescribed.dose} · {l.prescribed.frequency} · {l.prescribed.durationDays} days</p>
                  {!l.options.some((o) => o.offers.length) ? <p className="mt-2 text-sm text-amber-800">Not in stock at an HNW pharmacy right now.</p> : (
                    <div className="mt-3 space-y-2">
                      {l.options.flatMap((o) => o.offers.slice(0, 3).map((of) => (
                        <div key={of.productId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
                          <span className="min-w-0"><span className="block text-sm font-medium text-navy">{o.medicine.name} {o.medicine.strength} · {o.medicine.packSize}</span><span className="text-xs text-slate-500">{of.org.displayName}, {of.org.city}</span></span>
                          <span className="flex items-center gap-3"><ScheduleBadge schedule={o.medicine.schedule} /><span className="font-semibold">{formatINR(of.pricePaise)}</span><AddToCart productId={of.productId} size="sm" label="Add" /></span>
                        </div>
                      )))}
                    </div>
                  )}
                </div>
              ))}
            </CardBody>
          </Card>
        )}
      </div>
      <aside className="space-y-4">
        <Card>
          <CardHeader title="Pharmacist checks" />
          <CardBody className="space-y-3">
            {!rx.orders?.length ? <p className="text-sm text-slate-600">Not used for an order yet. Add the medicines to your cart and choose this prescription at checkout.</p> : rx.orders.map((o) => (
              <Link key={o.id} href={`/pharmacy/delivery-tracking?order=${o.id}`} className="flex items-start gap-3 rounded-2xl bg-soft p-3 hover:bg-navy-50">
                {o.rxStatus === 'APPROVED' ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" /> : o.rxStatus === 'REJECTED' ? <XCircle className="h-5 w-5 shrink-0 text-rose-600" /> : <Clock className="h-5 w-5 shrink-0 text-amber-600" />}
                <span className="min-w-0"><span className="block text-sm font-semibold text-navy">{o.code} · {o.pharmacy}</span><Badge tone={RXR_TONE[o.rxStatus]}>{RXR_LABEL[o.rxStatus]}</Badge><span className="block text-xs text-slate-500">Order: {PHARMACY_ORDER_STATUS_LABEL[o.status]}</span>{o.rxNote && <span className="block text-xs text-slate-600">“{o.rxNote}”</span>}</span>
              </Link>
            ))}
          </CardBody>
        </Card>
        <Link href="/pharmacy/cart" className={buttonClass({ variant: 'accent', className: 'w-full' })}>Go to cart</Link>
      </aside>
    </div>
  );
}

function Inner() {
  const id = useSearchParams().get('rx');
  const rx = useMyRx(!id);
  if (id) return <Detail id={id} />;
  if (rx.isLoading) return <LoadingBlock rows={4} />;
  if (rx.error) return <ErrorState error={rx.error} onRetry={() => rx.refetch()} />;
  const all = rx.data!.flatMap((r) => (r.orders ?? []).map((o) => ({ r, o })));
  if (!all.length) return <EmptyState icon={<FileText className="h-8 w-8" />} title="No prescription checks yet" description="When you order prescription medicines, the pharmacist’s decision shows here." action={<Link href="/pharmacy/prescription-upload" className={buttonClass({})}>Add a prescription</Link>} />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {all.map(({ r, o }) => (
        <Link key={o.id} href={`/pharmacy/prescription-validation?rx=${r.id}`} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 hover:shadow-lift">
          <div className="flex items-center justify-between gap-2"><span className="font-semibold text-navy">{o.code}</span><Badge tone={RXR_TONE[o.rxStatus]}>{RXR_LABEL[o.rxStatus]}</Badge></div>
          <p className="mt-1 text-sm text-slate-600">{r.code} · Dr {r.doctorName.replace(/^Dr\.?\s*/i, '')} · {o.pharmacy}</p>
          {o.rxNote && <p className="mt-1 text-sm text-slate-700">“{o.rxNote}”</p>}
        </Link>
      ))}
    </div>
  );
}
export default function RxValidation() {
  return (
    <PharmacyShell title="Prescription check" description="Every prescription order is checked by the pharmacy’s registered pharmacist before it is accepted.">
      <RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={4} />}><Inner /></Suspense>}</RequireAuth>
      <Notice tone="info">A pharmacist may decline a prescription that is unclear, expired, incomplete or not for the patient. You are refunded in full when that happens.</Notice>
    </PharmacyShell>
  );
}

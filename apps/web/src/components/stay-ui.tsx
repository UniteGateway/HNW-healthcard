'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, CheckCircle2, Circle, FileText, Receipt, ShieldCheck, ClipboardList } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, Table, Td, cn } from '@hnw/ui';
import { ADMISSION_NOT_EMERGENCY } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, formatINR } from '@/lib/format';
import { stayTone, type Bill, type Discharge, type Stay, type StayListRow } from '@/lib/stays';

export function StayBadge({ status, label }: { status: string; label: string }) {
  return <Badge tone={stayTone(status)}>{label}</Badge>;
}

export function EmergencyNotice() {
  return <Notice tone="warning" title="Not for emergencies">{ADMISSION_NOT_EMERGENCY}</Notice>;
}

const TABS = [
  { href: '/hospitals/admission-assistance', label: 'Stay', icon: BedDouble },
  { href: '/hospitals/insurance-coordination', label: 'Insurance', icon: ShieldCheck },
  { href: '/hospitals/billing', label: 'Bill', icon: Receipt },
  { href: '/hospitals/discharge-summary', label: 'Discharge summary', icon: FileText },
];

export function StayTabs({ id, current }: { id: string; current: string }) {
  return (
    <nav aria-label="Hospital stay" className="mb-5 flex gap-1 overflow-x-auto rounded-2xl bg-white p-1 ring-1 ring-navy-100">
      {TABS.map((t) => (
        <Link key={t.href} href={`${t.href}?id=${id}`} aria-current={current === t.href ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm', current === t.href ? 'bg-navy font-semibold text-white' : 'text-navy hover:bg-navy-50')}>
          <t.icon className="h-4 w-4" aria-hidden /> {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** Lists the member's stays, linking each to `page`. */
export function MyStays({ page, empty, filter }: { page: string; empty?: React.ReactNode; filter?: (r: StayListRow) => boolean }) {
  const q = useQuery({ queryKey: ['stays', 'mine'], queryFn: () => api<StayListRow[]>('/admissions/mine') });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = filter ? q.data!.filter(filter) : q.data!;
  if (!rows.length) return <>{empty ?? <EmptyState icon={<BedDouble className="h-8 w-8" />} title="No hospital stays yet" description="Planned stays you request through HNW, and bed bookings the hospital confirms, appear here." />}</>;
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <Link key={r.id} href={`${page}?id=${r.id}`} className="block rounded-2xl bg-white p-4 ring-1 ring-navy-100 transition hover:ring-navy-300">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-navy">{r.hospitalName?.replace(' (Sample)', '')} <span className="text-xs font-normal text-slate-500">· {r.code}</span></p>
            <StayBadge status={r.status} label={r.statusLabel} />
          </div>
          <p className="mt-1 text-sm text-slate-600">{r.patientName} · {r.source === 'BED_BOOKING' ? 'From a bed booking' : 'Planned stay'} · {r.admittedAt ? `admitted ${fmtDate(r.admittedAt)}` : `planned ${fmtDate(r.plannedFor)}`}</p>
          {!!r.billTotalPaise && <p className="mt-1 text-xs text-slate-500">Bill {formatINR(r.billTotalPaise)}{r.finalised ? (r.patientDuePaise ? ` · you owe ${formatINR(r.patientDuePaise)}` : ' · nothing due from you') : ' · running total'}</p>}
        </Link>
      ))}
    </div>
  );
}

export function useStay(id: string | null) {
  return useQuery({ queryKey: ['stay', id], queryFn: () => api<Stay>(`/admissions/${id}`), enabled: !!id });
}

export function StayHeader({ s }: { s: Stay }) {
  return (
    <Card className="mb-5">
      <CardBody className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">{s.code} · {s.source === 'BED_BOOKING' ? `Bed booking ${s.booking?.code ?? ''}` : 'Planned stay'}{s.isDemo ? ' · sample data' : ''}</p>
          <p className="text-lg font-semibold text-navy">{s.hospital?.displayName}</p>
          <p className="text-sm text-slate-600">{s.patient.patientName}, {s.patient.patientAge} · {s.ward ? `Ward ${s.ward}` : `Planned for ${fmtDate(s.plannedFor)}`}</p>
        </div>
        <StayBadge status={s.status} label={s.statusLabel} />
      </CardBody>
    </Card>
  );
}

export function Checklist({ s, onToggle, party, busy }: { s: Stay; onToggle?: (key: string, done: boolean) => void; party: 'MEMBER' | 'HOSPITAL'; busy?: boolean }) {
  return (
    <ul className="space-y-2">
      {s.checklist.map((c) => {
        const mine = c.party === party && c.key !== 'PREAUTH';
        return (
          <li key={c.key} className="flex items-start gap-3 rounded-xl bg-slate-50 px-3 py-2">
            {mine && onToggle ? (
              <input type="checkbox" className="mt-1 h-4 w-4" checked={c.done} disabled={busy} onChange={(e) => onToggle(c.key, e.target.checked)} aria-label={c.label} />
            ) : c.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-green-600" aria-hidden /> : <Circle className="mt-0.5 h-4 w-4 text-slate-300" aria-hidden />}
            <div className="flex-1 text-sm">
              <p className="text-navy">{c.label}</p>
              <p className="text-xs text-slate-500">{c.party === 'MEMBER' ? 'Patient' : 'Hospital'}{c.requiredToAdmit ? ' · needed before admission' : ''}{c.done && c.at ? ` · done ${fmtDateTime(c.at)}` : ''}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function BillView({ bill, booking }: { bill: Bill; booking: Stay['booking'] }) {
  const b = bill.balance;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['Bill total', formatINR(bill.totals.totalPaise)],
          ['Paid by patient', formatINR(b.paidByPatientPaise)],
          ['Insurer (paid + approved)', formatINR(b.paidByInsurerPaise + b.insurerPendingPaise)],
          [bill.finalisedAt ? 'You owe' : 'Running balance', formatINR(b.patientDuePaise)],
        ].map(([k, v], i) => (
          <div key={k} className={cn('rounded-2xl p-3 ring-1', i === 3 && b.patientDuePaise > 0 ? 'bg-orange-50 ring-orange-200' : 'bg-white ring-navy-100')}>
            <p className="text-xs text-slate-500">{k}</p>
            <p className="text-lg font-semibold text-navy">{v}</p>
          </div>
        ))}
      </div>
      {!bill.finalisedAt && <Notice tone="info">This is a running bill. The hospital issues the final bill after discharge.</Notice>}
      {bill.items.length ? (
        <Table head={['Item', 'Qty', 'Rate', 'GST', 'Amount']}>
          {bill.items.map((i) => (
            <tr key={i.id} className={i.voided ? 'text-slate-400 line-through' : ''}>
              <Td><p className="font-medium text-navy">{i.description}</p><p className="text-xs text-slate-500">{i.categoryLabel}</p></Td>
              <Td>{i.quantity}</Td>
              <Td>{formatINR(i.unitPaise)}</Td>
              <Td>{i.taxBps / 100}%</Td>
              <Td className="font-medium">{formatINR(i.amountPaise)}</Td>
            </tr>
          ))}
        </Table>
      ) : <EmptyState icon={<ClipboardList className="h-8 w-8" />} title="No charges yet" description="Charges appear here as the hospital adds them." />}
      {!!bill.totals.taxPaise && <p className="text-right text-xs text-slate-500">Includes GST {formatINR(bill.totals.taxPaise)}</p>}
      {bill.payments.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold text-navy">Payments the hospital recorded</p>
          <ul className="space-y-1 text-sm">
            {bill.payments.map((p) => <li key={p.id} className="flex justify-between rounded-xl bg-slate-50 px-3 py-2"><span>{fmtDateTime(p.at)} · {p.source === 'INSURER' ? 'Insurer' : 'Patient'} · {p.method.replace('_', ' ').toLowerCase()}{p.reference ? ` · ${p.reference}` : ''}</span><span className="font-medium">{formatINR(p.amountPaise)}</span></li>)}
          </ul>
        </div>
      )}
      {booking && <Notice tone="info" title="Bed charges">Bed booking {booking.code} is billed through HNW, separately from this hospital bill: {formatINR(booking.paidPaise - booking.refundedPaise)} paid of {formatINR(booking.totalPaise)}.</Notice>}
      <p className="text-xs text-slate-500">HNW doesn’t collect hospital bills. Pay the hospital directly; it records payments here. Most treatment is GST-exempt; the hospital sets tax per line.</p>
    </div>
  );
}

export function DischargeView({ d, hospital, patient }: { d: Discharge & { signer?: { fullName: string } | null }; hospital: string; patient: Stay['patient'] }) {
  const row = (k: string, v?: string | null) => (v ? <div className="grid gap-1 border-b border-slate-100 py-2 sm:grid-cols-[200px_1fr]"><dt className="text-sm text-slate-500">{k}</dt><dd className="whitespace-pre-line text-sm text-navy">{v}</dd></div> : null);
  return (
    <Card>
      <CardHeader title={`Discharge summary — ${hospital}`} description={`${patient.patientName}, ${patient.patientAge} · signed ${fmtDateTime(d.signedAt)}`} />
      <CardBody>
        <dl>
          {row('Admission diagnosis', d.admissionDiagnosis)}
          {row('Final diagnosis', d.finalDiagnosis)}
          {row('Procedures', d.procedures)}
          {row('Course in hospital', d.hospitalCourse)}
          {row('Condition at discharge', d.conditionAtDischarge)}
        </dl>
        {d.medicines.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-sm font-semibold text-navy">Medicines to take at home</p>
            <Table head={['Medicine', 'Dose', 'When', 'Days']}>
              {d.medicines.map((m, i) => <tr key={i}><Td>{m.name}</Td><Td>{m.dose}</Td><Td>{m.frequency}</Td><Td>{m.days}</Td></tr>)}
            </Table>
          </div>
        )}
        <dl className="mt-4">
          {row('Follow-up', d.followUp)}
          {row('Instructions', d.instructions)}
        </dl>
        <Notice tone="danger" title="Come back or call 108 at once if" className="mt-4">{d.warningSigns}</Notice>
        <p className="mt-4 text-sm text-slate-600">Signed by <span className="font-medium text-navy">{d.signedBy}</span>{d.registration ? ` (${d.registration})` : ''}. Written by the treating hospital; HNW doesn’t change it.</p>
      </CardBody>
    </Card>
  );
}

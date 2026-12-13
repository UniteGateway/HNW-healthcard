'use client';
import Link from 'next/link';
import Image from 'next/image';
import { Check, Clock3, FileText, FlaskConical, Gift, Home, MapPin, Minus, Plus, ScanLine, ShieldCheck, Star, TriangleAlert } from 'lucide-react';
import { Badge, cn } from '@hnw/ui';
import { LAB_CATEGORY_LABEL, LAB_STATUS_LABEL, MODALITY_LABEL, RESULT_FLAG_LABEL, RX_STATUS_LABEL, type LabBookingStatus, type ResultFlag, type RxStatus } from '@hnw/validation';
import { fmtDateTime, formatINR } from '@/lib/format';
import { BOOKING_TONE, RX_TONE, type LabHit, type LabReportView, type LabTest } from '@/lib/labs';
import { IMG } from './visuals';

const LAB_IMAGES = [IMG.labs, IMG.imaging, IMG.ct];
export const labImage = (id: string) => LAB_IMAGES[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % LAB_IMAGES.length];

export function LabBookingBadge({ status }: { status: LabBookingStatus }) {
  return <Badge tone={BOOKING_TONE[status]}>{LAB_STATUS_LABEL[status]}</Badge>;
}
export function RxBadge({ status }: { status: RxStatus }) {
  if (status === 'NOT_REQUIRED') return null;
  return <Badge tone={RX_TONE[status]}>{RX_STATUS_LABEL[status]}</Badge>;
}

export function TurnaroundLabel({ hours }: { hours: number }) {
  return <>{hours < 24 ? `Report in ${hours} h` : `Report in ${Math.round(hours / 24)} day${hours >= 48 ? 's' : ''}`}</>;
}

export function LabCard({ l }: { l: LabHit }) {
  return (
    <Link href={`/diagnostics/labs/${l.id}`} className="group flex overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
      <div className="relative hidden w-40 shrink-0 sm:block">
        <Image src={labImage(l.id)} alt="" fill sizes="160px" className="object-cover" />
        <span className="absolute bottom-2 left-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-white">Representative photo</span>
      </div>
      <div className="min-w-0 flex-1 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate font-semibold text-navy group-hover:underline">{l.displayName}</h3>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><MapPin className="h-3.5 w-3.5" aria-hidden />{l.addressLine}, {l.city}</p>
          </div>
          {l.ratingCount > 0 && <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-navy"><Star className="h-4 w-4 fill-gold text-gold" aria-hidden />{l.ratingAvg.toFixed(1)}</span>}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {l.memberBenefit && <Badge tone="gold"><Gift className="mr-1 inline h-3 w-3" aria-hidden />Member health check</Badge>}
          {l.homeCollection && <Badge tone="info"><Home className="mr-1 inline h-3 w-3" aria-hidden />Home collection</Badge>}
          {l.modalities.map((m) => <Badge key={m} tone="neutral">{MODALITY_LABEL[m]}</Badge>)}
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-2 text-sm">
          <span className="text-slate-600">{l.testCount} tests{l.fromPaise !== null && <> · from <span className="font-semibold text-navy">{formatINR(l.fromPaise)}</span></>}</span>
          {l.nextSlotAt && <span className="flex items-center gap-1 text-xs text-emerald-700"><Clock3 className="h-3.5 w-3.5" aria-hidden />Next slot {fmtDateTime(l.nextSlotAt)}</span>}
        </div>
      </div>
    </Link>
  );
}

export function TestRow({ t, selected, onToggle, showLab }: { t: LabTest; selected?: boolean; onToggle?: () => void; showLab?: boolean }) {
  const scan = t.category === 'IMAGING' || !!t.modality;
  return (
    <div className={cn('flex flex-wrap items-center gap-3 rounded-2xl p-4 ring-1 transition', selected ? 'bg-orange-50/60 ring-orange-200' : 'bg-white ring-navy-100/70')}>
      <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', scan ? 'bg-navy-50 text-navy' : 'bg-orange-50 text-orange-600')}>{scan ? <ScanLine className="h-5 w-5" aria-hidden /> : <FlaskConical className="h-5 w-5" aria-hidden />}</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-navy">{t.name}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
          <span>{LAB_CATEGORY_LABEL[t.category]}</span>
          <span><TurnaroundLabel hours={t.turnaroundHours} /></span>
          {t.fastingHours > 0 && <span>Fasting {t.fastingHours} h</span>}
          {t.homeCollection && <span className="text-sky-700">Home collection</span>}
          {showLab && t.org && <Link href={`/diagnostics/labs/${t.org.id}`} className="font-medium text-navy hover:underline">{t.org.displayName}, {t.org.city}</Link>}
        </p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {t.needsPrescription && <Badge tone="warning"><FileText className="mr-1 inline h-3 w-3" aria-hidden />Doctor’s prescription needed</Badge>}
          {t.benefitCode && <Badge tone="gold"><Gift className="mr-1 inline h-3 w-3" aria-hidden />Member benefit</Badge>}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span className="font-semibold text-navy">{formatINR(t.pricePaise)}</span>
        {onToggle && (
          <button type="button" onClick={onToggle} aria-pressed={selected} aria-label={selected ? `Remove ${t.name}` : `Add ${t.name}`} className={cn('grid h-9 w-9 place-items-center rounded-full ring-1 transition', selected ? 'bg-orange text-white ring-orange' : 'bg-white text-navy ring-navy-100 hover:bg-soft')}>
            {selected ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          </button>
        )}
      </div>
    </div>
  );
}

export function Timeline({ events, status }: { events: Array<{ label: string; note: string | null; at: string }>; status: LabBookingStatus }) {
  const steps = ['Booked', status === 'CANCELLED' ? 'Cancelled' : 'Sample collected', 'Processing at the lab', 'Report ready'];
  const done = (label: string) => events.find((e) => e.label === label || (label === 'Sample collected' && e.label === 'Scan done'));
  if (status === 'CANCELLED' || status === 'NO_SHOW') {
    return (
      <ol className="space-y-3">
        {events.map((e, i) => <li key={i} className="flex gap-3"><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-slate-400" /><div><p className="text-sm font-semibold text-navy">{e.label}</p><p className="text-xs text-slate-500">{fmtDateTime(e.at)}{e.note && ` · ${e.note}`}</p></div></li>)}
      </ol>
    );
  }
  return (
    <ol className="relative space-y-5">
      {steps.map((s, i) => {
        const e = done(s);
        const current = !e && (i === 0 || done(steps[i - 1]));
        return (
          <li key={s} className="relative flex gap-3">
            {i < steps.length - 1 && <span aria-hidden className={cn('absolute left-[11px] top-7 h-[calc(100%-4px)] w-0.5', e ? 'bg-emerald-300' : 'bg-navy-100')} />}
            <span className={cn('relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full ring-4 ring-white', e ? 'bg-emerald-500 text-white' : current ? 'bg-orange text-white' : 'bg-navy-100 text-transparent')}>{e ? <Check className="h-3.5 w-3.5" /> : <span className="h-2 w-2 rounded-full bg-current" />}</span>
            <div className="min-w-0">
              <p className={cn('text-sm font-semibold', e || current ? 'text-navy' : 'text-slate-400')}>{e?.label ?? s}</p>
              {e ? <p className="text-xs text-slate-500">{fmtDateTime(e.at)}{e.note && ` · ${e.note}`}</p> : current && <p className="text-xs text-orange-700">Next step</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const FLAG_CLS: Record<ResultFlag, string> = { LOW: 'bg-sky-50 text-sky-800 ring-sky-200', NORMAL: 'bg-emerald-50 text-emerald-700 ring-emerald-200', HIGH: 'bg-rose-50 text-rose-700 ring-rose-200', NA: 'bg-slate-50 text-slate-500 ring-slate-200' };
export function FlagPill({ flag }: { flag: ResultFlag }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', FLAG_CLS[flag])}>{flag !== 'NORMAL' && flag !== 'NA' && <TriangleAlert className="h-3 w-3" aria-hidden />}{RESULT_FLAG_LABEL[flag]}</span>;
}
export const rangeText = (low: number | null | undefined, high: number | null | undefined) => (low != null && high != null ? `${low} – ${high}` : low != null ? `≥ ${low}` : high != null ? `≤ ${high}` : '—');

export function ResultTables({ tests }: { tests: LabReportView['tests'] }) {
  return (
    <div className="space-y-6">
      {tests.map((t) => (
        <section key={t.testId}>
          <h3 className="mb-2 font-semibold text-navy">{t.name}</h3>
          {t.rows.length > 0 && (
            <div className="overflow-x-auto rounded-2xl ring-1 ring-navy-100/70">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="bg-soft text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2.5 font-semibold">Test</th><th className="px-4 py-2.5 font-semibold">Result</th><th className="px-4 py-2.5 font-semibold">Reference range</th><th className="px-4 py-2.5 font-semibold">Flag</th></tr></thead>
                <tbody>
                  {t.rows.map((r) => (
                    <tr key={r.key} className="border-t border-navy-50">
                      <td className="px-4 py-2.5 text-navy">{r.name}</td>
                      <td className={cn('px-4 py-2.5 font-semibold', r.flag === 'HIGH' ? 'text-rose-700' : r.flag === 'LOW' ? 'text-sky-800' : 'text-navy')}>{r.value ?? '—'} {r.value && r.unit && <span className="font-normal text-slate-500">{r.unit}</span>}</td>
                      <td className="px-4 py-2.5 text-slate-600">{rangeText(r.low, r.high)} {r.unit ?? ''}</td>
                      <td className="px-4 py-2.5"><FlagPill flag={r.flag} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {t.remarks && <p className="mt-2 rounded-xl bg-soft p-3 text-sm text-slate-700">{t.remarks}</p>}
        </section>
      ))}
    </div>
  );
}

export function ClinicalNotice({ className }: { className?: string }) {
  return (
    <div className={cn('flex gap-3 rounded-2xl bg-sky-50 p-4 text-sm text-sky-900 ring-1 ring-sky-200', className)}>
      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <p>Lab results support your doctor’s assessment — they are not a diagnosis. Ranges vary by lab, age and sex. Discuss results outside the range with a doctor. For chest pain, breathing difficulty or fainting, call <a className="font-semibold underline" href="tel:112">112</a> or an ambulance on <a className="font-semibold underline" href="tel:108">108</a>.</p>
    </div>
  );
}

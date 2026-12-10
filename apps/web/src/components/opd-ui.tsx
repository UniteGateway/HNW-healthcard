'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BadgeCheck, CalendarDays, Gift, MapPin, Phone, ShieldAlert, Star, Stethoscope } from 'lucide-react';
import { Badge, Card, EmptyState, cn } from '@hnw/ui';
import { specialtyLabel } from '@hnw/validation';
import { formatINR } from '@/lib/format';
import { APPT_LABEL, APPT_TONE, dayKey, dayLabel, timeLabel, type ApptStatus, type HospitalHit, type Slot } from '@/lib/opd';
import { IMG } from './visuals';

export function AppointmentBadge({ status }: { status: ApptStatus }) {
  return <Badge tone={APPT_TONE[status]}>{APPT_LABEL[status]}</Badge>;
}

/** OPD is for planned, non-urgent care. Shown on every booking surface. */
export function OpdUrgentNotice({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-start gap-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-red-100', className)}>
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p><span className="font-semibold">OPD is for planned, non-urgent care.</span> For chest pain, breathing difficulty, stroke signs, severe injury or bleeding, call <a className="font-semibold underline" href="tel:112">112</a> or an ambulance on <a className="font-semibold underline" href="tel:108">108</a> — do not wait for an appointment.</p>
    </div>
  );
}

const HOSPITAL_IMAGES = [IMG.hospital, IMG.doctorClinic, IMG.doctor, IMG.bed];
export const hospitalImage = (id: string) => HOSPITAL_IMAGES[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % HOSPITAL_IMAGES.length];

export function HospitalCard({ h, specialty }: { h: HospitalHit; specialty?: string }) {
  return (
    <Card className="group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lift">
      <Link href={`/hospitals/${h.id}${specialty ? `?specialty=${specialty}` : ''}`} className="flex h-full flex-col sm:flex-row">
        <div className="relative h-40 shrink-0 overflow-hidden sm:h-auto sm:w-52">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={hospitalImage(h.id)} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
          <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-navy">Representative photo</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-navy group-hover:underline">{h.displayName}</h3>
              <p className="flex items-center gap-1 text-sm text-slate-500"><MapPin className="h-3.5 w-3.5" aria-hidden /> {h.addressLine}, {h.city}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {h.memberBenefit && <Badge tone="gold"><Gift className="mr-1 inline h-3 w-3" />HNW member benefit</Badge>}
              {h.isDemo && <Badge>Sample</Badge>}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {h.departments.slice(0, 6).map((d) => <span key={d.specialty} className={cn('rounded-full px-2.5 py-1 text-xs', d.specialty === specialty ? 'bg-orange text-white' : 'bg-navy-50 text-navy')}>{d.name}</span>)}
            {h.departments.length > 6 && <span className="rounded-full bg-navy-50 px-2.5 py-1 text-xs text-slate-600">+{h.departments.length - 6}</span>}
          </div>
          <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
            <span className="flex items-center gap-1.5 font-semibold text-navy"><CalendarDays className="h-4 w-4 text-orange" aria-hidden /> {h.openSlots7d} open slots this week</span>
            {h.freeSlots7d > 0 && <span className="text-emerald-700">{h.freeSlots7d} reserved for members</span>}
            {h.ratingCount > 0 && <span className="flex items-center gap-1 text-slate-600"><Star className="h-3.5 w-3.5 fill-gold text-gold" aria-hidden /> {h.ratingAvg.toFixed(1)}</span>}
          </div>
        </div>
      </Link>
    </Card>
  );
}

/**
 * Day tabs + time chips. Member-reserved slots are marked; they can only be booked with an OPD benefit.
 */
export function SlotPicker({ slots, onPick, selectedId, canUseFree, hrefFor, showDoctor = true }: { slots: Slot[]; onPick?: (s: Slot) => void; selectedId?: string; canUseFree?: boolean; hrefFor?: (s: Slot) => string; showDoctor?: boolean }) {
  const days = useMemo(() => {
    const m = new Map<string, Slot[]>();
    for (const s of slots) {
      const k = dayKey(s.startsAt);
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return [...m.entries()];
  }, [slots]);
  const [day, setDay] = useState<string | null>(null);
  const active = days.find(([k]) => k === day) ?? days[0];
  if (!days.length) return <EmptyState icon={<CalendarDays className="h-8 w-8" />} title="No open slots in this period" description="Try another specialty or check back later — hospitals add OPD sessions every week." />;
  const byDoctor = new Map<string, Slot[]>();
  for (const s of active[1]) byDoctor.set(s.session.professional.id, [...(byDoctor.get(s.session.professional.id) ?? []), s]);
  return (
    <div>
      <div role="tablist" aria-label="Choose a day" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        {days.map(([k, list]) => {
          const open = list.filter((s) => s.available > 0).length;
          return (
            <button key={k} role="tab" aria-selected={active[0] === k} onClick={() => setDay(k)} className={cn('flex shrink-0 flex-col items-center rounded-2xl px-4 py-2 text-sm ring-1 transition', active[0] === k ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-navy-100 hover:bg-soft')}>
              <span className="font-semibold">{dayLabel(list[0].startsAt)}</span>
              <span className={cn('text-[11px]', active[0] === k ? 'text-white/70' : 'text-slate-500')}>{open} open</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 space-y-5">
        {[...byDoctor.values()].map((list) => {
          const doc = list[0].session.professional;
          return (
            <div key={doc.id}>
              {showDoctor && (
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/hospitals/doctors/${doc.id}`} className="flex items-center gap-2 font-semibold text-navy hover:underline"><Stethoscope className="h-4 w-4 text-orange" aria-hidden />{doc.fullName}</Link>
                  <span className="text-xs text-slate-500">{list[0].session.department.name} · fee {formatINR(list[0].session.feePaise)} at the hospital</span>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {list.map((s) => {
                  const full = s.available <= 0;
                  const locked = s.memberFree && !canUseFree;
                  const cls = cn(
                    'relative min-w-[5.5rem] rounded-xl px-3 py-2 text-center text-sm font-medium ring-1 transition',
                    full ? 'cursor-not-allowed bg-slate-50 text-slate-400 line-through ring-slate-100' : selectedId === s.id ? 'bg-orange text-white ring-orange' : s.memberFree ? 'bg-amber-50 text-amber-900 ring-amber-200 hover:bg-amber-100' : 'bg-white text-navy ring-navy-100 hover:bg-soft',
                    locked && !full && 'opacity-60',
                  );
                  const label = (
                    <>
                      {timeLabel(s.startsAt)}
                      {s.memberFree && <span className="block text-[10px] font-semibold uppercase tracking-wide">{full ? 'Taken' : 'Member'}</span>}
                    </>
                  );
                  if (full || locked) return <span key={s.id} className={cls} title={locked ? 'Reserved for HNW members using an OPD benefit at this hospital' : 'Taken'} aria-disabled="true">{label}</span>;
                  if (hrefFor) return <Link key={s.id} href={hrefFor(s)} className={cls}>{label}</Link>;
                  return <button key={s.id} type="button" onClick={() => onPick?.(s)} aria-pressed={selectedId === s.id} className={cls}>{label}</button>;
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-100 ring-1 ring-amber-200" /> Reserved for HNW members using an OPD benefit</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-white ring-1 ring-navy-100" /> Open to everyone · consultation fee paid at the hospital</span>
      </p>
    </div>
  );
}

export function HospitalContact({ org }: { org: { displayName: string; addressLine: string; city: string; contactPhone: string } }) {
  return (
    <div className="space-y-1 text-sm text-slate-600">
      <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange" aria-hidden />{org.addressLine}, {org.city}</p>
      <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-orange" aria-hidden /><a href={`tel:${org.contactPhone}`} className="hover:underline">{org.contactPhone}</a></p>
    </div>
  );
}

export function DoctorLine({ d }: { d: { fullName: string; specialty: string | null; qualifications: string | null; yearsExperience?: number } }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-navy-500 to-navy text-sm font-bold text-white">{d.fullName.replace(/^Dr\s+/, '').split(' ').slice(0, 2).map((w) => w[0]).join('')}</span>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 font-semibold text-navy">{d.fullName}<BadgeCheck className="h-4 w-4 text-emerald-600" aria-label="HNW-verified registration" /></p>
        <p className="truncate text-xs text-slate-500">{[d.specialty && specialtyLabel(d.specialty), d.qualifications, d.yearsExperience ? `${d.yearsExperience} yrs` : null].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
  );
}

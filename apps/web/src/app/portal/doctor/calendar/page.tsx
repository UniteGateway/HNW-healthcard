'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, MonitorSmartphone, Repeat, Stethoscope } from 'lucide-react';
import { Button, Card, CardBody, ErrorState, LoadingBlock, PageHeader, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtTime, humanize } from '@/lib/format';

interface Ev { id: string; type: 'OPD' | 'TELE' | 'FOLLOW_UP'; startsAt: string; endsAt: string; title: string; place: string; status: string; booked: number | null; capacity: number | null }
const TZ = 'Asia/Kolkata';
const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
/** Monday 00:00 IST of the week containing `d`, as a UTC instant. */
function weekStart(d: Date) {
  const ist = new Date(d.getTime() + 5.5 * 3_600_000);
  const dow = (ist.getUTCDay() + 6) % 7;
  const mid = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - dow);
  return new Date(mid - 5.5 * 3_600_000);
}
const STYLE: Record<Ev['type'], { cls: string; icon: typeof Stethoscope; label: string }> = {
  OPD: { cls: 'border-l-navy bg-navy-50', icon: Stethoscope, label: 'OPD session' },
  TELE: { cls: 'border-l-orange bg-orange-50', icon: MonitorSmartphone, label: 'Scheduled teleconsultation' },
  FOLLOW_UP: { cls: 'border-l-gold bg-gold-50', icon: Repeat, label: 'Follow-up due' },
};

export default function DoctorCalendar() {
  const [start, setStart] = useState(() => weekStart(new Date()));
  const q = useQuery({ queryKey: ['doctor', 'calendar', start.toISOString()], queryFn: () => api<{ events: Ev[] }>(`/doctor/calendar?from=${encodeURIComponent(start.toISOString())}&days=7`) });
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * 86_400_000));
  const today = dayKey(new Date());
  const range = `${days[0].toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: TZ })} – ${days[6].toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ })}`;
  const shift = (w: number) => setStart((s) => new Date(s.getTime() + w * 7 * 86_400_000));
  const evs = q.data?.events ?? [];
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Doctor console" title="Calendar" description="Your OPD sessions, scheduled teleconsultations and follow-ups due, in one week view." actions={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" aria-label="Previous week" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="secondary" size="sm" onClick={() => setStart(weekStart(new Date()))}>This week</Button>
          <Button variant="secondary" size="sm" aria-label="Next week" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      } />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-navy" aria-live="polite">{range}</p>
        <ul className="flex flex-wrap gap-3 text-xs text-slate-600">{(Object.keys(STYLE) as Ev['type'][]).map((t) => { const S = STYLE[t]; return <li key={t} className="flex items-center gap-1.5"><S.icon className="h-3.5 w-3.5" aria-hidden />{S.label}</li>; })}</ul>
      </div>
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <>
          {evs.length === 0 && <p className="rounded-2xl bg-soft px-4 py-3 text-sm text-slate-600">Nothing scheduled this week. Your hospital administrator opens OPD sessions for you; teleconsultations appear when patients book a time.</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
            {days.map((d) => {
              const k = dayKey(d);
              const items = evs.filter((e) => dayKey(new Date(e.startsAt)) === k);
              return (
                <Card key={k} className={cn('min-w-0', k === today && 'ring-2 ring-orange')}>
                  <CardBody className="space-y-2 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ })}{k === today && <span className="ml-1 text-orange">· Today</span>}</p>
                    {items.length === 0 ? <p className="text-xs text-slate-400">Free</p> : items.map((e) => {
                      const S = STYLE[e.type];
                      const href = e.type === 'OPD' ? null : `/portal/doctor/consultations/${e.id}`;
                      const inner = (
                        <>
                          <p className="flex items-center gap-1 text-xs font-semibold text-navy"><S.icon className="h-3.5 w-3.5 shrink-0" aria-hidden />{e.type === 'FOLLOW_UP' ? 'Follow-up' : `${fmtTime(e.startsAt)}${e.type === 'OPD' ? `–${fmtTime(e.endsAt)}` : ''}`}</p>
                          <p className="mt-0.5 break-words text-xs text-slate-700">{e.title}</p>
                          <p className="text-[11px] text-slate-500">{e.type === 'OPD' ? `${e.place} · ${e.booked}/${e.capacity} booked` : humanize(e.place)}{e.status === 'CANCELLED' && ' · Cancelled'}</p>
                        </>
                      );
                      return href ? <Link key={e.id} href={href} className={cn('block rounded-xl border-l-4 p-2 hover:opacity-90', S.cls)}>{inner}</Link> : <div key={e.id} className={cn('rounded-xl border-l-4 p-2', S.cls, e.status === 'CANCELLED' && 'opacity-60')}>{inner}</div>;
                    })}
                  </CardBody>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

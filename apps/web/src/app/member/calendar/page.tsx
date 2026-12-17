'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, LoadingBlock, buttonClass, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtTime, humanize } from '@/lib/format';
import { MemberPage } from '@/components/member-ui';
import type { CalendarEvent } from '@/lib/member';

const DOT: Record<CalendarEvent['kind'], string> = { OPD: 'bg-sky-500', TELE: 'bg-emerald-500', LAB: 'bg-amber-500', BOOKING: 'bg-violet-500', FOLLOW_UP: 'bg-orange', MEMBERSHIP: 'bg-navy', CARD: 'bg-slate-400' };
const LABEL: Record<CalendarEvent['kind'], string> = { OPD: 'Hospital visit', TELE: 'Video consult', LAB: 'Lab test', BOOKING: 'Booking', FOLLOW_UP: 'Follow-up due', MEMBERSHIP: 'Membership', CARD: 'Printed card' };
const IST = 'Asia/Kolkata';
const dayKey = (d: string | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date(d));

function Inner() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1)); });
  const from = new Date(month.getTime() - 7 * 864e5);
  const to = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 8));
  const q = useQuery({ queryKey: ['calendar', month.toISOString()], queryFn: () => api<CalendarEvent[]>(`/member/calendar?from=${from.toISOString()}&to=${to.toISOString()}`) });
  const [sel, setSel] = useState(() => dayKey(new Date()));
  const byDay = useMemo(() => { const m = new Map<string, CalendarEvent[]>(); for (const e of q.data ?? []) { const k = dayKey(e.start); m.set(k, [...(m.get(k) ?? []), e]); } return m; }, [q.data]);
  const first = month.getUTCDay();
  const days = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((first + days) / 7) * 7 }, (_, i) => { const d = i - first + 1; return d >= 1 && d <= days ? `${month.toISOString().slice(0, 7)}-${String(d).padStart(2, '0')}` : null; });
  const today = dayKey(new Date());
  const shift = (n: number) => setMonth(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + n, 1)));
  const selected = byDay.get(sel) ?? [];
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <CardBody>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-navy" aria-live="polite">{month.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
            <div className="flex gap-1"><Button variant="ghost" size="sm" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></Button><Button variant="ghost" size="sm" onClick={() => { const d = new Date(); setMonth(new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1))); setSel(today); }}>Today</Button><Button variant="ghost" size="sm" aria-label="Next month" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></Button></div>
          </div>
          {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
            <div role="grid" aria-label="Month view" className={cn('grid grid-cols-7 gap-1', q.isLoading && 'opacity-50')}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} role="columnheader" className="pb-1 text-center text-xs font-semibold text-slate-500">{d}</div>)}
              {cells.map((c, i) => c ? (
                <button key={c} type="button" role="gridcell" aria-selected={sel === c} aria-label={`${c}${byDay.get(c)?.length ? `, ${byDay.get(c)!.length} events` : ''}`} onClick={() => setSel(c)}
                  className={cn('flex min-h-16 flex-col items-center rounded-xl p-1.5 text-sm transition hover:bg-soft', sel === c && 'bg-navy text-white hover:bg-navy', c === today && sel !== c && 'ring-2 ring-orange')}>
                  <span className="font-medium">{Number(c.slice(8))}</span>
                  <span className="mt-1 flex flex-wrap justify-center gap-0.5">{(byDay.get(c) ?? []).slice(0, 4).map((e) => <span key={e.id} className={cn('h-1.5 w-1.5 rounded-full', DOT[e.kind])} />)}</span>
                </button>
              ) : <div key={`x${i}`} />)}
            </div>
          )}
          <ul className="mt-4 flex flex-wrap gap-3 text-xs text-slate-500">{Object.entries(LABEL).map(([k, l]) => <li key={k} className="flex items-center gap-1.5"><span className={cn('h-2 w-2 rounded-full', DOT[k as CalendarEvent['kind']])} />{l}</li>)}</ul>
        </CardBody>
      </Card>
      <Card>
        <CardBody>
          <h2 className="font-semibold text-navy">{new Date(`${sel}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          {q.isLoading ? <LoadingBlock rows={2} /> : !selected.length ? <EmptyState title="Nothing on this day" description="Pick a day with a dot to see what's on." /> : (
            <ul className="mt-3 space-y-2">{selected.map((e) => (
              <li key={e.id}><Link href={e.href} className="block rounded-xl border border-navy-50 p-3 text-sm hover:border-orange">
                <p className="flex items-center gap-2"><span className={cn('h-2 w-2 rounded-full', DOT[e.kind])} /><span className="font-semibold text-navy">{e.title}</span></p>
                <p className="text-xs text-slate-500">{['FOLLOW_UP', 'MEMBERSHIP'].includes(e.kind) ? 'All day' : fmtTime(e.start)} · {e.detail}</p>
                <Badge tone="neutral" className="mt-1">{humanize(e.status)}</Badge>
              </Link></li>
            ))}</ul>
          )}
          <a href="/api/member/calendar.ics" download className={cn(buttonClass({ variant: 'secondary', size: 'sm' }), 'mt-5 w-full justify-center')}><CalendarPlus className="h-4 w-4" /> Add to my phone calendar</a>
          <p className="mt-2 text-xs text-slate-500">Downloads the next 180 days as a calendar file. Event titles don&apos;t include health details.</p>
        </CardBody>
      </Card>
    </div>
  );
}

export default function CalendarPage() {
  return <MemberPage title="Calendar" description="Visits, tests, bookings, follow-ups and renewal dates.">{() => <Inner />}</MemberPage>;
}

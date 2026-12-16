'use client';
import Link from 'next/link';
import { useState } from 'react';
import { CalendarDays, MapPin, Megaphone, Users } from 'lucide-react';
import { Badge, Card, CardBody, EmptyState, ErrorState, LoadingBlock, Select, buttonClass } from '@hnw/ui';
import { fmtDate, fmtTime } from '@/lib/format';
import { useBloodDirectory, useBloodDrives } from '@/lib/blood';
import { MemberPage } from '@/components/blood-ui';

export default function BloodDrives() {
  const [city, setCity] = useState('');
  const dir = useBloodDirectory();
  const q = useBloodDrives(city);
  return (
    <MemberPage title="Blood drives" description="Donation camps run by licensed blood centres at offices, colleges and community halls." actions={<Select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className="w-44"><option value="">All cities</option>{(dir.data?.cities ?? []).map((c) => <option key={c.city}>{c.city}</option>)}</Select>}>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : q.data!.length === 0 ? <EmptyState icon={<Megaphone className="h-8 w-8" />} title="No drives scheduled here" description="Check back soon, or book at a blood centre any day." action={<Link href="/blood-bank/donation-appointment" className={buttonClass({ variant: 'accent', size: 'sm' })}>Book at a centre</Link>} /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {q.data!.map((d) => {
            const start = new Date(d.startsAt);
            const pct = Math.round(((d.capacity - d.seatsLeft) / d.capacity) * 100);
            return (
              <Card key={d.id} className="overflow-hidden"><div className="flex">
                <div className="flex w-24 shrink-0 flex-col items-center justify-center bg-rose-600 p-3 text-white">
                  <span className="text-xs uppercase tracking-wider">{start.toLocaleDateString('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' })}</span>
                  <span className="text-3xl font-bold leading-none">{start.toLocaleDateString('en-IN', { day: 'numeric', timeZone: 'Asia/Kolkata' })}</span>
                  <span className="text-xs">{start.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' })}</span>
                </div>
                <CardBody className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-navy">{d.title}</h2>{d.isDemo && <Badge tone="gold">Sample</Badge>}</div>
                  <p className="flex gap-1.5 text-sm text-slate-600"><MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {d.venue}, {d.city}</p>
                  <p className="flex gap-1.5 text-sm text-slate-600"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0" /> {fmtDate(d.startsAt)}, {fmtTime(d.startsAt)}–{fmtTime(d.endsAt)}</p>
                  <p className="text-xs text-slate-500">Run by {d.bank}{d.organiser ? ` with ${d.organiser}` : ''}</p>
                  <div><div className="h-1.5 overflow-hidden rounded-full bg-rose-100" aria-hidden><div className="h-full rounded-full bg-rose-600" style={{ width: `${pct}%` }} /></div><p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Users className="h-3.5 w-3.5" /> {d.seatsLeft} of {d.capacity} places left</p></div>
                  <Link href={`/blood-bank/donation-appointment?drive=${d.id}`} className={buttonClass({ variant: d.seatsLeft ? 'accent' : 'secondary', size: 'sm' })}>{d.seatsLeft ? 'Book a place' : 'Full'}</Link>
                </CardBody>
              </div></Card>
            );
          })}
        </div>
      )}
      <p className="text-xs text-slate-500">Every drive is run by a licensed blood centre with the camp approval required by the State Blood Transfusion Council.</p>
    </MemberPage>
  );
}

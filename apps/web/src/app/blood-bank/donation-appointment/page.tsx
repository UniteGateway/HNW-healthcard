'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarHeart } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, LoadingBlock, Notice, Select, buttonClass, cn } from '@hnw/ui';
import { APPOINTMENT_STATUS_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtTime } from '@/lib/format';
import { useBloodDirectory, useBloodDrives, useDonor } from '@/lib/blood';
import { MemberPage } from '@/components/blood-ui';

const istDay = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

function Booker() {
  const sp = useSearchParams();
  const qc = useQueryClient();
  const donor = useDonor();
  const dir = useBloodDirectory();
  const drives = useBloodDrives();
  const [mode, setMode] = useState<'bank' | 'drive'>(sp.get('drive') ? 'drive' : 'bank');
  const [bankId, setBankId] = useState(sp.get('bank') ?? '');
  const [driveId, setDriveId] = useState(sp.get('drive') ?? '');
  const [day, setDay] = useState(istDay(new Date(Date.now() + 86400_000)));
  const [kind, setKind] = useState('WHOLE_BLOOD');
  const [slot, setSlot] = useState<string | null>(null);
  const [driveTime, setDriveTime] = useState('');
  const slots = useQuery({ queryKey: ['blood', 'slots', bankId, day], queryFn: () => api<{ slots: Array<{ startsAt: string; left: number }> }>(`/blood/banks/${bankId}/slots?date=${day}`), enabled: mode === 'bank' && !!bankId });
  const book = useMutation({
    mutationFn: () => api<{ code: string }>('/blood/appointments', { method: 'POST', body: mode === 'bank' ? { bloodBankId: bankId, startsAt: slot, kind, requestCode: sp.get('request') ?? undefined } : { driveId, startsAt: driveTime, kind: 'WHOLE_BLOOD' } }),
    onSuccess: () => { setSlot(null); qc.invalidateQueries({ queryKey: ['blood'] }); },
  });
  const cancel = useMutation({ mutationFn: (id: string) => api(`/blood/appointments/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['blood'] }) });
  if (donor.isLoading) return <LoadingBlock rows={4} />;
  const d = donor.data?.donor;
  if (!d) return <EmptyState icon={<CalendarHeart className="h-8 w-8" />} title="Register as a donor first" action={<Link href="/blood-bank/donor-registration" className={buttonClass({ variant: 'accent', size: 'sm' })}>Register</Link>} />;
  const upcoming = (donor.data?.appointments ?? []).filter((a) => a.upcoming);
  const past = (donor.data?.appointments ?? []).filter((a) => !a.upcoming);
  const bank = dir.data?.banks.find((b) => b.id === bankId);
  const drive = drives.data?.find((x) => x.id === driveId);
  const screeningOk = d.screening && d.screening.outcome !== 'NOT_ELIGIBLE' && Date.now() - new Date(d.screening.at).getTime() < 30 * 86400_000;
  const driveTimes: string[] = [];
  if (drive) for (let t = new Date(drive.startsAt).getTime(); t < new Date(drive.endsAt).getTime(); t += 30 * 60_000) driveTimes.push(new Date(t).toISOString());
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        {d.permanentlyDeferred ? <Notice tone="warning" title="Please don’t book">The blood centre has advised you not to donate. Please speak to them for details.</Notice>
          : !screeningOk ? <Notice tone="warning" title="Check your eligibility first">You need a health check from the last 30 days before booking. <Link href="/blood-bank/eligibility-screening" className="font-semibold underline">Answer the questions</Link></Notice>
          : !d.canBookNow ? <Notice tone="warning" title={`You can next donate from ${fmtDate(d.nextEligible.WHOLE_BLOOD)}`}>Book a date on or after then.</Notice> : null}
        <Card><CardHeader title="Where" action={
          <div className="flex rounded-full bg-slate-100 p-1 text-sm">{(['bank', 'drive'] as const).map((m) => <button key={m} type="button" onClick={() => setMode(m)} className={cn('rounded-full px-3 py-1', mode === m ? 'bg-white font-semibold text-navy shadow' : 'text-slate-600')}>{m === 'bank' ? 'Blood centre' : 'Blood drive'}</button>)}</div>
        } /><CardBody className="grid gap-4 sm:grid-cols-3">
          {mode === 'bank' ? (
            <>
              <Field label="Blood centre" htmlFor="b" className="sm:col-span-3"><Select id="b" value={bankId} onChange={(e) => { setBankId(e.target.value); setSlot(null); }}><option value="">Choose a centre</option>{(dir.data?.banks ?? []).map((b) => <option key={b.id} value={b.id}>{b.name} — {b.city}</option>)}</Select></Field>
              <Field label="Date" htmlFor="dt"><Input id="dt" type="date" value={day} min={istDay()} onChange={(e) => { setDay(e.target.value); setSlot(null); }} /></Field>
              <Field label="Donation" htmlFor="k"><Select id="k" value={kind} onChange={(e) => setKind(e.target.value)}><option value="WHOLE_BLOOD">Whole blood (~10 min)</option>{bank?.apheresis && <option value="APHERESIS">Platelets, apheresis (~90 min)</option>}</Select></Field>
            </>
          ) : (
            <>
              <Field label="Blood drive" htmlFor="dr" className="sm:col-span-2"><Select id="dr" value={driveId} onChange={(e) => { setDriveId(e.target.value); setDriveTime(''); }}><option value="">Choose a drive</option>{(drives.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.title} — {fmtDate(x.startsAt)}, {x.city}</option>)}</Select></Field>
              <Field label="Time" htmlFor="dtm"><Select id="dtm" value={driveTime} onChange={(e) => setDriveTime(e.target.value)} disabled={!drive}><option value="">Choose</option>{driveTimes.map((t) => <option key={t} value={t}>{fmtTime(t)}</option>)}</Select></Field>
              {drive && <p className="text-sm text-slate-600 sm:col-span-3">{drive.venue}, {drive.city} · run by {drive.bank} · {drive.seatsLeft} places left. Drives collect whole blood only.</p>}
            </>
          )}
        </CardBody>
          {mode === 'bank' && bankId && (
            <CardBody className="border-t border-navy-50">
              <p className="mb-3 text-sm font-medium text-navy">Times on {fmtDate(`${day}T12:00:00+05:30`)} (India time)</p>
              {slots.isLoading ? <LoadingBlock rows={2} /> : !slots.data?.slots.length ? <p className="text-sm text-slate-500">No times left on this day. Try another date.</p> : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6" role="radiogroup" aria-label="Time">
                  {slots.data.slots.map((s) => (
                    <button key={s.startsAt} type="button" role="radio" aria-checked={slot === s.startsAt} disabled={!s.left} onClick={() => setSlot(s.startsAt)} className={cn('rounded-xl px-2 py-2 text-sm ring-1 transition disabled:cursor-not-allowed disabled:opacity-40', slot === s.startsAt ? 'bg-navy text-white ring-navy' : 'bg-white ring-slate-200 hover:bg-navy-50')}>
                      <span className="block font-semibold">{fmtTime(s.startsAt)}</span><span className="block text-[11px] opacity-70">{s.left ? `${s.left} left` : 'Full'}</span>
                    </button>
                  ))}
                </div>
              )}
            </CardBody>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-navy-50 p-5">
            {book.error ? <p className="text-sm text-red-700">{book.error instanceof ApiError ? book.error.message : 'Could not book'}</p> : book.data ? <p className="text-sm text-emerald-700">Booked — your code is <strong className="font-mono">{book.data.code}</strong></p> : <p className="text-xs text-slate-500">Eat a meal and drink water before you come. Bring photo ID.</p>}
            <Button variant="accent" disabled={book.isPending || d.permanentlyDeferred || (mode === 'bank' ? !slot : !driveTime)} onClick={() => book.mutate()}>{book.isPending ? 'Booking…' : 'Book this time'}</Button>
          </div>
        </Card>
      </div>
      <aside className="space-y-4">
        <Card><CardHeader title="Your bookings" /><CardBody className="space-y-3">
          {upcoming.length === 0 ? <p className="text-sm text-slate-500">No upcoming bookings.</p> : upcoming.map((a) => (
            <div key={a.id} className="rounded-2xl bg-rose-50 p-3 text-sm">
              <p className="font-semibold text-navy">{fmtDateTime(a.startsAt)}</p>
              <p className="text-slate-600">{a.drive ?? a.bank}, {a.city}</p>
              <p className="font-mono text-xs text-slate-500">{a.code}</p>
              <button type="button" className="mt-1 text-xs font-semibold text-red-700 hover:underline" disabled={cancel.isPending} onClick={() => { if (confirm('Cancel this booking?')) cancel.mutate(a.id); }}>Cancel booking</button>
            </div>
          ))}
          {past.slice(0, 4).map((a) => <p key={a.id} className="flex justify-between text-xs text-slate-500"><span>{fmtDate(a.startsAt)} · {a.drive ?? a.bank}</span><Badge>{APPOINTMENT_STATUS_LABEL[a.status]}</Badge></p>)}
        </CardBody></Card>
      </aside>
    </div>
  );
}
export default function DonationAppointment() {
  return <MemberPage title="Book a donation" description="Choose a licensed blood centre or a blood drive, then a time."><Suspense fallback={<LoadingBlock rows={4} />}><RequireAuth>{() => <Booker />}</RequireAuth></Suspense></MemberPage>;
}

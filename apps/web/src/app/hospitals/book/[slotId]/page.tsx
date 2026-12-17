'use client';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Gift, MapPin } from 'lucide-react';
import { Button, Card, ErrorState, Field, Input, LoadingBlock, Notice, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth, type Me } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { newKey } from '@/lib/membership';
import { dayLabel, timeLabel, type SlotDetail } from '@/lib/opd';
import { DoctorLine, OpdUrgentNotice } from '@/components/opd-ui';

function Book({ slotId, me }: { slotId: string; me: Me }) {
  const router = useRouter();
  const qc = useQueryClient();
  const slot = useQuery({ queryKey: ['opd-slot', slotId], queryFn: () => api<SlotDetail>(`/hospitals/slots/${slotId}`) });
  const orgId = slot.data?.session.orgId;
  const benefit = useQuery({ queryKey: ['opd-benefit', orgId], enabled: !!orgId, queryFn: () => api<{ eligible: boolean; title?: string; remaining?: number | null; tier?: string; restrictions?: string | null }>(`/opd/benefit?orgId=${orgId}`) });
  const [patientName, setPatientName] = useState(me.name.replace(/\s*\(Sample\)/, ''));
  const [reason, setReason] = useState('');
  const [useBenefit, setUseBenefit] = useState(false);
  const [agree, setAgree] = useState(false);
  const [key] = useState(newKey);
  useEffect(() => { if (slot.data?.memberFree && benefit.data?.eligible) setUseBenefit(true); }, [slot.data, benefit.data]);
  const book = useMutation({
    mutationFn: () => api<{ id: string }>('/opd/appointments', { body: { slotId, useBenefit, patientName, reason, idempotencyKey: key } }),
    onSuccess: (a) => { qc.invalidateQueries({ queryKey: ['member-home'] }); router.push(`/hospitals/appointments/${a.id}?new=1`); },
  });
  if (slot.isLoading) return <LoadingBlock rows={6} />;
  if (slot.error) return <ErrorState error={slot.error} />;
  const s = slot.data!;
  const free = useBenefit && benefit.data?.eligible;
  const blocked = s.past || s.available <= 0 || (s.memberFree && !benefit.data?.eligible);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <Card className="p-6">
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); book.mutate(); }}>
          {s.past && <Notice tone="danger">This slot has already started. <Link className="underline" href={`/hospitals/${s.session.orgId}`}>Pick another time</Link></Notice>}
          {!s.past && s.available <= 0 && <Notice tone="danger">This slot has just been taken. <Link className="underline" href={`/hospitals/${s.session.orgId}`}>Pick another time</Link></Notice>}
          {s.memberFree && !benefit.data?.eligible && !benefit.isLoading && <Notice tone="warning">This slot is reserved for HNW members with an OPD benefit at this hospital. <Link className="underline" href={`/hospitals/${s.session.orgId}`}>Choose an open slot</Link> or <Link className="underline" href="/membership/card-comparison">see membership cards</Link>.</Notice>}
          <Field label="Patient name" htmlFor="pn" required hint="The person who will see the doctor. It must match their ID at the hospital desk."><Input id="pn" value={patientName} onChange={(e) => setPatientName(e.target.value)} maxLength={120} /></Field>
          <Field label="Reason for visit" htmlFor="reason" required hint="Shared only with the hospital and the doctor. Encrypted at rest."><Textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Cough and fever for 3 days" /></Field>
          {benefit.data?.eligible && (
            <label className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-sm ring-1 ring-amber-200">
              <input type="checkbox" className="mt-1" checked={useBenefit} disabled={s.memberFree} onChange={(e) => setUseBenefit(e.target.checked)} />
              <span><span className="font-semibold text-navy"><Gift className="mr-1 inline h-4 w-4 text-amber-700" />Use my {benefit.data.title}</span><br /><span className="text-slate-600">{benefit.data.remaining ?? 'Unlimited'} left this period on your {benefit.data.tier} card. Returned if you cancel at least 2 hours before; a late cancellation or missed visit uses it.{benefit.data.restrictions ? ` ${benefit.data.restrictions}` : ''}</span></span>
            </label>
          )}
          <label className="flex items-start gap-2 text-sm text-slate-600">
            <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I understand this is a planned OPD visit, not emergency care; the doctor decides on any tests or treatment; and the hospital may ask for ID at check-in.</span>
          </label>
          {book.error && <Notice tone="danger">{(book.error as Error).message}</Notice>}
          <Button type="submit" variant="accent" className="w-full sm:w-auto" loading={book.isPending} disabled={blocked || !agree || patientName.trim().length < 2 || reason.trim().length < 3}>Confirm appointment</Button>
        </form>
      </Card>
      <aside className="space-y-4">
        <Card className="p-5">
          <DoctorLine d={s.session.professional} />
          <div className="mt-4 space-y-2 text-sm">
            <p className="flex items-center gap-2 font-semibold text-navy"><CalendarClock className="h-4 w-4 text-orange" aria-hidden />{dayLabel(s.startsAt)}, {timeLabel(s.startsAt)} – {timeLabel(s.endsAt)}</p>
            <p className="flex items-start gap-2 text-slate-600"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange" aria-hidden />{s.session.org.displayName} · {s.session.department.name}{s.session.department.location ? `, ${s.session.department.location}` : ''}</p>
          </div>
          <div className="mt-4 rounded-xl bg-soft px-4 py-3 text-sm">
            <p className="text-xs text-slate-500">Consultation fee</p>
            <p className="font-semibold text-navy">{free ? <><s className="mr-1.5 font-normal text-slate-400">{formatINR(s.session.feePaise)}</s>Covered by your membership</> : `${formatINR(s.session.feePaise)}, paid at the hospital`}</p>
          </div>
          <p className="mt-2 text-xs text-slate-500">HNW does not collect OPD fees. Tests, medicines or procedures the doctor advises are charged separately by the hospital.</p>
        </Card>
        <OpdUrgentNotice />
      </aside>
    </div>
  );
}

export default function BookingPage({ params }: { params: Promise<{ slotId: string }> }) {
  const { slotId } = use(params);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Hospitals & OPD</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Confirm your OPD appointment</h1>
      <RequireAuth>{(me) => <Book slotId={slotId} me={me} />}</RequireAuth>
    </div>
  );
}

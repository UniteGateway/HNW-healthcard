'use client';
import Link from 'next/link';
import { use } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck } from 'lucide-react';
import { Card, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { dayLabel, timeLabel, useAppointment } from '@/lib/opd';
import { AppointmentBadge } from '@/components/opd-ui';

function Qr({ id }: { id: string }) {
  const q = useAppointment(id);
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  return (
    <Card className="mx-auto max-w-md p-6 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">OPD check-in</p>
      <h1 className="mt-1 text-2xl font-bold text-navy">{a.code}</h1>
      <p className="text-sm text-slate-600">{a.slot.session.professional.fullName} · {dayLabel(a.slot.startsAt)}, {timeLabel(a.slot.startsAt)}</p>
      <div className="mt-2"><AppointmentBadge status={a.status} /></div>
      {a.checkInToken ? (
        <>
          <div className="mx-auto mt-5 w-fit rounded-2xl bg-white p-4 ring-1 ring-navy-100">
            <QRCodeSVG value={a.checkInToken} size={220} fgColor="#102A46" level="M" aria-label="Check-in QR code" role="img" />
          </div>
          <p className="mt-4 text-sm text-slate-600">{a.checkIn === 'OPEN' ? 'Show this to the reception desk.' : a.checkIn === 'EARLY' ? 'Reception can scan this from 60 minutes before your time.' : 'The check-in window has closed. Please speak to reception.'}</p>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-slate-500"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />The code identifies this appointment only — no health details. It changes if you reschedule.</p>
        </>
      ) : (
        <Notice tone="info" className="mt-5 text-left">{a.status === 'BOOKED' ? 'Check-in code unavailable.' : 'No check-in needed — this appointment is ' + a.status.toLowerCase().replace('_', ' ') + '.'}</Notice>
      )}
      <Link href={`/hospitals/appointments/${id}`} className="mt-5 inline-block text-sm font-medium text-orange-600 hover:underline">Appointment details</Link>
    </Card>
  );
}

export default function QrPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <div className="px-4 py-10"><RequireAuth>{() => <Qr id={id} />}</RequireAuth></div>;
}

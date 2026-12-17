'use client';
import Link from 'next/link';
import { use } from 'react';
import { RequireAuth } from '@/lib/session';
import { BookingWorkspace } from '@/components/booking-workspace';

export default function MemberBooking({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500"><Link href="/marketplace/bookings" className="hover:underline">← My bookings</Link></nav>
      <RequireAuth>{() => <BookingWorkspace id={id} agreementHref={`/marketplace/bookings/${id}/agreement`} invoiceHref={(i) => `/marketplace/invoices/${i}`} />}</RequireAuth>
    </div>
  );
}

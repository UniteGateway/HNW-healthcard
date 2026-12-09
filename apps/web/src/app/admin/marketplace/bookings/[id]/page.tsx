'use client';
import Link from 'next/link';
import { use } from 'react';
import { BookingWorkspace } from '@/components/booking-workspace';

export default function AdminBooking({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div>
      <nav className="mb-4 text-sm text-slate-500"><Link href="/admin/marketplace/bookings" className="hover:underline">← Bookings</Link></nav>
      <BookingWorkspace id={id} agreementHref={`/marketplace/bookings/${id}/agreement`} invoiceHref={(i) => `/marketplace/invoices/${i}`} />
    </div>
  );
}

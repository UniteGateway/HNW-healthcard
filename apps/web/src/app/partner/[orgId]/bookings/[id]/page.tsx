'use client';
import { use } from 'react';
import { BookingWorkspace } from '@/components/booking-workspace';
import { useOrg } from '../../org-context';

export default function PartnerBooking({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  useOrg();
  return <BookingWorkspace id={id} agreementHref={`/marketplace/bookings/${id}/agreement`} invoiceHref={(i) => `/marketplace/invoices/${i}`} />;
}

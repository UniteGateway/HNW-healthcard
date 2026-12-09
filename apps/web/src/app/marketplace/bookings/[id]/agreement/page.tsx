'use client';
import Link from 'next/link';
import { use } from 'react';
import { RequireAuth } from '@/lib/session';
import { AgreementView } from '@/components/documents';

export default function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <nav className="no-print mb-4 text-sm text-slate-500"><Link href={`/marketplace/bookings/${id}`} className="hover:underline">← Back to booking</Link></nav>
      <RequireAuth>{() => <AgreementView bookingId={id} />}</RequireAuth>
    </div>
  );
}

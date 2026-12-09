'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock } from 'lucide-react';
import { Button, EmptyState, ErrorState, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime, formatINR } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { LinkButton } from '@/components/link-button';
import { BookingStatusBadge, UrgencyBadge } from '@/components/status';

export interface BookingRow { id: string; code: string; status: string; urgency: string; startsAt: string; endsAt: string; totalPaise: number; paidPaise: number; requesterType: string; createdAt: string; resource: { title: string; kind: string; vertical: string }; providerOrg: { id: string; displayName: string; city: string }; requesterOrg: { displayName: string } | null; requesterUser: { name: string } }

function Mine() {
  useRealtime();
  const q = useQuery({ queryKey: ['bookings', 'mine'], queryFn: () => api<BookingRow[]>('/bookings/mine') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <EmptyState icon={<CalendarClock className="h-8 w-8" />} title="No bookings yet" description="Bed admission requests, lab tests, home-care staff and home equipment you request appear here." action={<LinkButton href="/marketplace">Browse the marketplace</LinkButton>} />;
  return (
    <Table head={['Booking', 'Listing', 'Provider', 'When', 'Total', 'Status']}>
      {q.data.map((b) => (
        <tr key={b.id} className="hover:bg-soft">
          <Td><Link href={`/marketplace/bookings/${b.id}`} className="font-mono text-xs font-medium text-navy underline">{b.code}</Link></Td>
          <Td className="font-medium text-navy">{b.resource.title}</Td>
          <Td>{b.providerOrg.displayName}</Td>
          <Td className="whitespace-nowrap text-xs">{fmtDateTime(b.startsAt)}</Td>
          <Td>{formatINR(b.totalPaise)}</Td>
          <Td><div className="flex gap-1"><BookingStatusBadge status={b.status} /><UrgencyBadge urgency={b.urgency} /></div></Td>
        </tr>
      ))}
    </Table>
  );
}

export default function MyBookings() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title="My bookings" description="Requests you made as an HNW member. Organisation (B2B) bookings live in the provider portal." />
      <RequireAuth>{() => <Mine />}</RequireAuth>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Activity, CalendarClock, Wallet } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, Stat, Table, Td } from '@hnw/ui';
import { IMG, WelcomeBanner } from '@/components/visuals';
import { MembershipCard } from '@/components/membership-card';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime, formatINR, firstName } from '@/lib/format';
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
  const active = q.data.filter((b) => !['COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED', 'REFUNDED'].includes(b.status));
  const upcoming = q.data.filter((b) => new Date(b.startsAt) > new Date() && active.includes(b));
  const paid = q.data.reduce((a, b) => a + b.paidPaise, 0);
  return (
    <div className="space-y-6">
    <div className="grid gap-4 sm:grid-cols-3">
      <Stat icon={<Activity />} label="Active requests" value={active.length} />
      <Stat icon={<CalendarClock />} accent="orange" label="Upcoming" value={upcoming.length} hint={upcoming[0] ? `Next: ${fmtDateTime(upcoming[0].startsAt)}` : undefined} />
      <Stat icon={<Wallet />} accent="green" label="Paid so far" value={formatINR(paid)} hint="Advances and balances" />
    </div>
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
    </div>
  );
}

export default function MyBookings() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <RequireAuth>{(me) => (
        <>
          <WelcomeBanner
            image={IMG.familyHome}
            eyebrow="HNW member"
            title="My bookings"
            description={`Hello ${firstName(me.name)} — requests you made as an HNW member. Organisation (B2B) bookings live in the provider portal.`}
            actions={<LinkButton href="/marketplace" variant="accent">New request</LinkButton>}
            aside={<div className="hidden w-64 rotate-[-4deg] drop-shadow-2xl lg:block"><MembershipCard tier="PLATINUM" holder={me.name} /></div>}
          />
          <Mine />
        </>
      )}</RequireAuth>
    </div>
  );
}

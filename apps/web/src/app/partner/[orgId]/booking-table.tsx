'use client';
import Link from 'next/link';
import { Table, Td } from '@hnw/ui';
import { fmtDateTime, formatINR } from '@/lib/format';
import { BookingStatusBadge, UrgencyBadge } from '@/components/status';
import type { BookingRow } from '@/app/marketplace/bookings/page';

export function BookingTable({ rows, orgId, counterparty }: { rows: BookingRow[]; orgId: string; counterparty: 'requester' | 'provider' }) {
  return (
    <Table head={['Booking', 'Listing', counterparty === 'requester' ? 'Requested by' : 'Provider', 'When', 'Value', 'Status']}>
      {rows.map((b) => (
        <tr key={b.id} className="hover:bg-soft">
          <Td><Link href={`/partner/${orgId}/bookings/${b.id}`} className="font-mono text-xs font-medium text-navy underline">{b.code}</Link></Td>
          <Td className="font-medium text-navy">{b.resource.title}</Td>
          <Td>{counterparty === 'requester' ? (b.requesterOrg?.displayName ?? `HNW member · ${b.requesterUser.name}`) : b.providerOrg.displayName}</Td>
          <Td className="whitespace-nowrap text-xs">{fmtDateTime(b.startsAt)}<br />→ {fmtDateTime(b.endsAt)}</Td>
          <Td>{formatINR(b.totalPaise)}</Td>
          <Td><div className="flex flex-wrap gap-1"><UrgencyBadge urgency={b.urgency} /><BookingStatusBadge status={b.status} /></div></Td>
        </tr>
      ))}
    </Table>
  );
}

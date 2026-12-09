'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Select, Table, Td } from '@hnw/ui';
import { BookingStatus, VERTICAL_LABELS, type Vertical } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtDateTime, formatINR, humanize } from '@/lib/format';
import { BookingStatusBadge, UrgencyBadge } from '@/components/status';

interface Row { id: string; code: string; status: string; urgency: string; requesterType: string; startsAt: string; totalPaise: number; paidPaise: number; refundedPaise: number; resource: { title: string; vertical: Vertical }; providerOrg: { id: string; displayName: string }; requesterOrg: { displayName: string } | null; settlement: { status: string } | null; _count: { disputes: number } }

function List() {
  const sp = useSearchParams();
  const router = useRouter();
  const f = { status: sp.get('status') ?? '', vertical: sp.get('vertical') ?? '', urgency: sp.get('urgency') ?? '' };
  const setF = (k: keyof typeof f, v: string) => router.replace(`/admin/marketplace/bookings${qs({ ...f, [k]: v || undefined })}`);
  const q = useQuery({ queryKey: ['admin', 'bookings', f], queryFn: () => api<Row[]>(`/admin/bookings${qs(f)}`) });
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Select aria-label="Status" value={f.status} onChange={(e) => setF('status', e.target.value)} className="w-56"><option value="">All statuses</option>{Object.values(BookingStatus).map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</Select>
        <Select aria-label="Vertical" value={f.vertical} onChange={(e) => setF('vertical', e.target.value)} className="w-56"><option value="">All verticals</option>{Object.entries(VERTICAL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select aria-label="Urgency" value={f.urgency} onChange={(e) => setF('urgency', e.target.value)} className="w-44"><option value="">Any urgency</option><option value="ROUTINE">Routine</option><option value="URGENT">Urgent</option><option value="EMERGENCY">Emergency</option></Select>
      </div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <EmptyState title="No bookings match" /> : (
        <Table head={['Booking', 'Listing', 'Provider ← requester', 'Starts', 'Total / paid / refunded', 'Status']}>
          {q.data.map((b) => (
            <tr key={b.id} className="hover:bg-soft">
              <Td><Link href={`/admin/marketplace/bookings/${b.id}`} className="font-mono text-xs text-navy underline">{b.code}</Link><p className="text-xs text-slate-500">{b.requesterType === 'MEMBER' ? 'B2C' : 'B2B'}</p></Td>
              <Td>{b.resource.title}<p className="text-xs text-slate-500">{VERTICAL_LABELS[b.resource.vertical]}</p></Td>
              <Td className="text-xs">{b.providerOrg.displayName}<br />← {b.requesterOrg?.displayName ?? 'HNW member'}</Td>
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(b.startsAt)}</Td>
              <Td className="whitespace-nowrap text-xs">{formatINR(b.totalPaise)}<br />{formatINR(b.paidPaise)} / {formatINR(b.refundedPaise)}</Td>
              <Td><div className="flex flex-wrap gap-1"><UrgencyBadge urgency={b.urgency} /><BookingStatusBadge status={b.status} />{b._count.disputes > 0 && <span className="text-xs text-danger">dispute</span>}</div></Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

export default function AdminBookings() {
  return (
    <div>
      <PageHeader eyebrow="Bookings" title="All marketplace bookings" description="Patient details are restricted to the two parties and are not shown here." />
      <Suspense fallback={<LoadingBlock />}><List /></Suspense>
    </div>
  );
}

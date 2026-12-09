'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Stat } from '@hnw/ui';
import { STATUS_LABELS } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR, humanize } from '@/lib/format';
import { useMe, isAdmin } from '@/lib/session';

interface O { organizations: Record<string, number>; pendingCredentials: number; pendingListings: number; openDisputes: number; emergencyOpen: number; awaitingSettlement: number; bookingsByStatus: Record<string, number>; gmvPaise: number; ledgerBalanced: boolean }

export default function AdminOverview() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api<O>('/admin/overview') });
  const expire = useMutation({ mutationFn: () => api<{ expired: number }>('/admin/jobs/expire', { method: 'POST' }), onSuccess: () => qc.invalidateQueries() });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const o = q.data!;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Overview" title="Marketplace operations" actions={isAdmin(me) && <Button variant="secondary" loading={expire.isPending} onClick={() => expire.mutate()}>Run expiry job now</Button>} />
      {expire.data && <Notice tone="success">Expired {expire.data.expired} stale booking(s) and released their capacity.</Notice>}
      {!o.ledgerBalanced && <Notice tone="danger" title="Ledger out of balance">Debits do not equal credits. Investigate before running settlements.</Notice>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/admin/marketplace/verifications"><Stat label="Providers awaiting verification" value={o.organizations.PENDING ?? 0} tone={o.organizations.PENDING ? 'alert' : 'default'} hint={`${o.pendingCredentials} documents pending`} /></Link>
        <Link href="/admin/marketplace/listings"><Stat label="Listings to review" value={o.pendingListings} tone={o.pendingListings ? 'alert' : 'default'} /></Link>
        <Link href="/admin/marketplace/disputes"><Stat label="Open disputes" value={o.openDisputes} tone={o.openDisputes ? 'alert' : 'default'} /></Link>
        <Link href="/admin/marketplace/settlements"><Stat label="Awaiting settlement" value={o.awaitingSettlement} /></Link>
        <Link href="/admin/marketplace/bookings?urgency=EMERGENCY"><Stat label="Emergency requests open" value={o.emergencyOpen} tone={o.emergencyOpen ? 'alert' : 'default'} hint="Not guaranteed — monitor responses" /></Link>
        <Stat label="GMV (completed)" value={formatINR(o.gmvPaise)} />
        <Stat label="Verified providers" value={o.organizations.VERIFIED ?? 0} />
        <Stat label="Ledger" value={o.ledgerBalanced ? 'Balanced' : 'Unbalanced'} />
      </div>
      <Card>
        <CardHeader title="Bookings by status" />
        <CardBody className="flex flex-wrap gap-2 text-sm">
          {Object.entries(o.bookingsByStatus).map(([s, n]) => <Link key={s} href={`/admin/marketplace/bookings?status=${s}`} className="rounded-full bg-navy-50 px-3 py-1 hover:bg-navy-100">{STATUS_LABELS[s as keyof typeof STATUS_LABELS] ?? humanize(s)}: <strong>{n}</strong></Link>)}
        </CardBody>
      </Card>
    </div>
  );
}

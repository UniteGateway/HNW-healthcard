'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Inbox } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Tabs } from '@hnw/ui';
import { api } from '@/lib/api';
import { EmergencyNotice } from '@/components/notices';
import type { BookingRow } from '@/app/marketplace/bookings/page';
import { useOrg } from '../org-context';
import { BookingTable } from '../booking-table';

const GROUPS = {
  action: ['REQUESTED', 'CONTRACT_PENDING', 'AWAITING_ADMISSION_CONFIRMATION'],
  upcoming: ['PAYMENT_PENDING', 'CONFIRMED', 'IN_PROGRESS'],
  done: ['COMPLETED', 'SETTLED'],
  closed: ['REJECTED', 'CANCELLED', 'EXPIRED'],
} as const;
type G = keyof typeof GROUPS | 'all';

export default function Requests() {
  const { org } = useOrg();
  const [tab, setTab] = useState<G>('action');
  const q = useQuery({ queryKey: ['incoming', org.id], queryFn: () => api<BookingRow[]>(`/orgs/${org.id}/bookings/incoming`) });
  const rows = (q.data ?? []).filter((b) => tab === 'all' || (GROUPS[tab] as readonly string[]).includes(b.status));
  const count = (g: keyof typeof GROUPS) => (q.data ?? []).filter((b) => (GROUPS[g] as readonly string[]).includes(b.status)).length;
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Provider approvals" title="Incoming requests" description="Review the compliance checklist, approve or reject, sign the agreement and run the engagement. Updates arrive in real time." />
      {(org.type === 'HOSPITAL') && <EmergencyNotice compact />}
      <Tabs value={tab} onChange={setTab} items={[{ value: 'action', label: 'Needs action', count: count('action') }, { value: 'upcoming', label: 'Upcoming', count: count('upcoming') }, { value: 'done', label: 'Completed', count: count('done') }, { value: 'closed', label: 'Closed', count: count('closed') }, { value: 'all', label: 'All' }]} />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : rows.length === 0 ? <EmptyState icon={<Inbox className="h-8 w-8" />} title="Nothing here" description="No bookings in this group." /> : <BookingTable rows={rows} orgId={org.id} counterparty="requester" />}
    </div>
  );
}

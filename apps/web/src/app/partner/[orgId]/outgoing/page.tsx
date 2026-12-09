'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { Button, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import type { BookingRow } from '@/app/marketplace/bookings/page';
import { useOrg } from '../org-context';
import { LinkButton } from '@/components/link-button';
import { BookingTable } from '../booking-table';

export default function Outgoing() {
  const { org } = useOrg();
  const q = useQuery({ queryKey: ['outgoing', org.id], queryFn: () => api<BookingRow[]>(`/orgs/${org.id}/bookings/outgoing`) });
  return (
    <div>
      <PageHeader eyebrow="B2B" title="Hire from other providers" description="Operation theatres, specialists, beds for transfers and diagnostic capacity your organisation has requested from other verified providers." actions={<LinkButton href="/marketplace/search"><Send className="h-4 w-4" /> Find capacity</LinkButton>} />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <EmptyState title="No outgoing requests" description="Search the marketplace and request as your organisation." action={<LinkButton href="/marketplace/search">Search the marketplace</LinkButton>} /> : <BookingTable rows={q.data} orgId={org.id} counterparty="provider" />}
    </div>
  );
}

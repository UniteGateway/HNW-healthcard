'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LifeBuoy, Plus } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import type { TicketSummary } from '@/lib/support';
import { NewTicketForm, TicketList } from '@/components/support-ui';

function Inner() {
  useRealtime();
  const router = useRouter();
  const [form, setForm] = useState(false);
  const q = useQuery({ queryKey: ['support', 'list', 'TICKET'], queryFn: () => api<TicketSummary[]>('/support/tickets?kind=TICKET') });
  return (
    <div className="space-y-5">
      {(form || (q.data && !q.data.length)) && (
        <Card><CardHeader title="New support request" description="We reply within 24 hours. You will get a notification." /><CardBody><NewTicketForm kind="TICKET" onCreated={(t) => router.push(`/support/tickets/${t.id}`)} /></CardBody></Card>
      )}
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data!.length > 0 && (
        <TicketList tickets={q.data!} empty={<EmptyState icon={<LifeBuoy className="h-8 w-8" />} title="No requests yet" />} />
      )}
      {!form && !!q.data?.length && <Button variant="accent" onClick={() => setForm(true)}><Plus className="h-4 w-4" /> New request</Button>}
    </div>
  );
}

export default function SupportTickets() {
  return (
    <div>
      <PageHeader eyebrow="Support" title="My support requests" description="Questions about your account, payments, bookings or the app." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

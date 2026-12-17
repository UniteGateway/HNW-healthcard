'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessagesSquare } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import type { TicketSummary } from '@/lib/support';
import { NewTicketForm, TicketList, TicketStatusBadge, TicketThread } from '@/components/support-ui';

function Inner() {
  useRealtime();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['support', 'list', 'CHAT'], queryFn: () => api<TicketSummary[]>('/support/tickets?kind=CHAT') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const active = q.data!.find((t) => ['OPEN', 'IN_PROGRESS', 'AWAITING_MEMBER'].includes(t.status));
  const past = q.data!.filter((t) => t.id !== active?.id);
  return (
    <div className="space-y-5">
      {active ? (
        <Card>
          <CardHeader title={active.subject} description={`${active.code} · ${active.assignedTo ? `Chatting with ${active.assignedTo}` : 'Waiting for the next available agent'}`} action={<TicketStatusBadge status={active.status} />} />
          <CardBody><TicketThread id={active.id} compact /></CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader title="Start a chat" description="An agent usually replies within an hour, 8 am – 10 pm. Messages update live." />
          <CardBody><NewTicketForm kind="CHAT" onCreated={() => qc.invalidateQueries({ queryKey: ['support', 'list', 'CHAT'] })} /></CardBody>
        </Card>
      )}
      {past.length > 0 && <div><h2 className="mb-2 text-lg font-semibold text-navy">Past chats</h2><TicketList tickets={past} /></div>}
    </div>
  );
}

export default function LiveChat() {
  return (
    <div>
      <PageHeader eyebrow="Support" title={<span className="flex items-center gap-2"><MessagesSquare className="h-7 w-7 text-orange" /> Live chat</span>} description="Talk to the HNW team about your account, bookings or payments." />
      <Notice tone="info" className="mb-5">Support agents can't give medical advice. For health concerns, book a teleconsultation.</Notice>
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

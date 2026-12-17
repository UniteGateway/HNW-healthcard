'use client';
import Link from 'next/link';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Card, CardBody, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import type { TicketDetail } from '@/lib/support';
import { TicketHeader, TicketThread } from '@/components/support-ui';
import { GRIEVANCE_OFFICER } from '@/lib/support';

function Inner({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['support', 'ticket', id], queryFn: () => api<TicketDetail>(`/support/tickets/${id}`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const t = q.data!;
  const back = t.kind === 'GRIEVANCE' ? '/support/grievance-tracker' : t.kind === 'CHAT' ? '/support/live-chat' : '/support/support-ticket';
  return (
    <div className="space-y-5">
      <Link href={back} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-navy"><ArrowLeft className="h-4 w-4" /> Back</Link>
      <TicketHeader t={t} />
      <TicketThread id={id} />
      {t.kind === 'GRIEVANCE' && <Card><CardBody className="text-sm text-slate-600">Not satisfied with the outcome? Write to the {GRIEVANCE_OFFICER.name} at <a className="font-semibold text-orange-600 underline" href={`mailto:${GRIEVANCE_OFFICER.email}?subject=${t.code}`}>{GRIEVANCE_OFFICER.email}</a> quoting {t.code}. You may also approach the National Consumer Helpline (1915).</CardBody></Card>}
    </div>
  );
}

export default function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RequireAuth>{() => <Inner id={id} />}</RequireAuth>;
}

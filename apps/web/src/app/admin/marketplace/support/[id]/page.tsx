'use client';
import Link from 'next/link';
import { use } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, UserCheck } from 'lucide-react';
import { Button, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { TicketHeader, TicketThread } from '@/components/support-ui';
import type { TicketDetail } from '@/lib/support';

export default function StaffTicket({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['support', 'ticket', id], queryFn: () => api<TicketDetail>(`/support/tickets/${id}`) });
  const assign = useMutation({ mutationFn: () => api(`/admin/support/tickets/${id}/assign`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['support'] }) });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/marketplace/support" className="inline-flex items-center gap-1 text-sm font-semibold text-navy hover:underline"><ArrowLeft className="h-4 w-4" /> Support desk</Link>
        <Button variant="secondary" size="sm" loading={assign.isPending} onClick={() => assign.mutate()}><UserCheck className="h-4 w-4" /> Assign to me</Button>
      </div>
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <TicketHeader t={q.data!} staff />}
      {assign.error && <p className="text-sm text-red-600">{(assign.error as Error).message}</p>}
      <TicketThread id={id} />
    </div>
  );
}

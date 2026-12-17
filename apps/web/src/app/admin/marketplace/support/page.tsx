'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlarmClock, Gavel, Headphones, MessageCircle, Star } from 'lucide-react';
import { ErrorState, LoadingBlock, PageHeader, Select, Stat, Tabs } from '@hnw/ui';
import { TICKET_STATUSES, TICKET_STATUS_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { useRealtime } from '@/lib/realtime';
import type { TicketSummary } from '@/lib/support';
import { TicketList } from '@/components/support-ui';

interface Queue { tickets: TicketSummary[]; counts: Partial<Record<'TICKET' | 'CHAT' | 'GRIEVANCE', number>>; overdue: number }
interface Stats { created: number; grievances: number; avgFirstResponseHours: number | null; withinResponseTarget: number | null; avgRating: number | null }

export default function SupportQueue() {
  useRealtime();
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [view, setView] = useState('all');
  const params = new URLSearchParams();
  if (kind) params.set('kind', kind);
  if (status) params.set('status', status);
  if (view === 'mine') params.set('mine', '1');
  if (view === 'overdue') params.set('overdue', '1');
  const q = useQuery({ queryKey: ['support', 'queue', params.toString()], queryFn: () => api<Queue>(`/admin/support/queue?${params}`), refetchInterval: 20_000 });
  const s = useQuery({ queryKey: ['support', 'stats'], queryFn: () => api<Stats>('/admin/support/stats') });
  const c = q.data?.counts ?? {};
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Support" title="Support desk" description="Requests, live chats and formal grievances, ordered by the reply deadline. Grievances must be acknowledged within 48 hours and resolved within 30 days." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<Headphones />} label="Open requests" value={c.TICKET ?? 0} />
        <Stat icon={<MessageCircle />} accent="gold" label="Open chats" value={c.CHAT ?? 0} />
        <Stat icon={<Gavel />} accent="orange" label="Open grievances" value={c.GRIEVANCE ?? 0} />
        <Stat icon={<AlarmClock />} accent={q.data?.overdue ? 'orange' : 'green'} label="Past a deadline" value={q.data?.overdue ?? 0} />
      </div>
      {s.data && (
        <p className="flex flex-wrap gap-x-5 gap-y-1 rounded-2xl bg-white px-4 py-3 text-sm text-slate-600 shadow-card ring-1 ring-navy-100/60">
          <span>Last 30 days: <b className="text-navy">{s.data.created}</b> requests ({s.data.grievances} grievances)</span>
          <span>First reply on average: <b className="text-navy">{s.data.avgFirstResponseHours ?? '—'} h</b></span>
          <span>Replied within target: <b className="text-navy">{s.data.withinResponseTarget ?? '—'}%</b></span>
          <span className="flex items-center gap-1">Member rating: <b className="text-navy">{s.data.avgRating ?? '—'}</b><Star className="h-3.5 w-3.5 fill-gold text-gold" /></span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={view} onChange={setView} items={[{ value: 'all', label: 'All open' }, { value: 'mine', label: 'Assigned to me' }, { value: 'overdue', label: 'Overdue' }]} />
        <Select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)} className="w-auto"><option value="">All types</option><option value="TICKET">Requests</option><option value="CHAT">Chats</option><option value="GRIEVANCE">Grievances</option></Select>
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto"><option value="">Open statuses</option>{TICKET_STATUSES.map((x) => <option key={x} value={x}>{TICKET_STATUS_LABEL[x]}</option>)}</Select>
      </div>
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <TicketList staff tickets={q.data!.tickets} hrefBase="/admin/marketplace/support" />}
    </div>
  );
}

'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Gavel, Plus } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@hnw/ui';
import { SLA } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { GRIEVANCE_OFFICER, type TicketSummary } from '@/lib/support';
import { NewTicketForm, TicketList } from '@/components/support-ui';

function Inner() {
  useRealtime();
  const router = useRouter();
  const [form, setForm] = useState(false);
  const q = useQuery({ queryKey: ['support', 'list', 'GRIEVANCE'], queryFn: () => api<TicketSummary[]>('/support/tickets?kind=GRIEVANCE') });
  return (
    <div className="space-y-5">
      {form ? (
        <Card><CardHeader title="File a grievance" description="For complaints about a service, a provider, a payment or how your data was handled." /><CardBody><NewTicketForm kind="GRIEVANCE" onCreated={(t) => router.push(`/support/tickets/${t.id}`)} /></CardBody></Card>
      ) : <Button variant="accent" onClick={() => setForm(true)}><Plus className="h-4 w-4" /> File a grievance</Button>}
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <TicketList tickets={q.data!} empty={<EmptyState icon={<Gavel className="h-8 w-8" />} title="No grievances" description="We hope it stays that way." />} />}
    </div>
  );
}

export default function Grievances() {
  return (
    <div>
      <PageHeader eyebrow="Complaints" title="Grievance tracker" description="Formal complaints are tracked against fixed deadlines." />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {[[`${SLA.GRIEVANCE.firstResponseHours} hours`, 'We acknowledge your grievance'], [`${SLA.GRIEVANCE.resolveDays} days`, 'We resolve it, with reasons'], ['Escalate', `${GRIEVANCE_OFFICER.name}, ${GRIEVANCE_OFFICER.email}`]].map(([a, b]) => (
          <div key={a} className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60"><p className="text-xl font-semibold text-navy">{a}</p><p className="text-sm text-slate-600">{b}</p></div>
        ))}
      </div>
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff, CheckCircle2, Stethoscope, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Input, LoadingBlock, Notice, Select } from '@hnw/ui';
import { MEASUREMENT_LABELS } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { HealthAlertRow } from '@/lib/iot';
import { AiNote, AiShell } from '@/components/ai-ui';

function AlertCard({ a }: { a: HealthAlertRow }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [note, setNote] = useState('');
  const m = useMutation({
    mutationFn: (action: 'ACKNOWLEDGE' | 'DISMISS' | 'BOOK_DOCTOR') => api<{ next: string | null }>(`/iot/alerts/${a.id}/review`, { method: 'POST', body: { action, note: note || undefined } }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['iot'] }); if (r.next) router.push(r.next); },
  });
  const urgent = a.level === 'URGENT';
  return (
    <Card className={urgent && a.status === 'OPEN' ? 'border-l-4 border-l-red-500' : a.status === 'OPEN' ? 'border-l-4 border-l-amber-400' : ''}>
      <CardBody className="space-y-2 text-sm">
        <p className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-navy">{a.title}</span><span className="flex gap-2"><Badge tone={urgent ? 'danger' : 'warning'}>{urgent ? 'Urgent' : 'Needs attention'}</Badge>{a.status !== 'OPEN' && <Badge tone="neutral">{a.status === 'DISMISSED' ? 'Dismissed' : 'Reviewed'}</Badge>}</span></p>
        <p className="text-slate-700">{a.advice}</p>
        <p className="text-xs text-slate-500">{MEASUREMENT_LABELS[a.type]} · {fmtDateTime(a.createdAt)}{a.reviewedAt ? ` · reviewed ${fmtDateTime(a.reviewedAt)}` : ''}{a.note ? ` · ${a.note}` : ''}</p>
        {urgent && a.status === 'OPEN' && <p className="flex gap-3 font-semibold text-red-700"><a href="tel:108" className="underline">Call 108</a><a href="tel:112" className="underline">Call 112</a></p>}
        {a.status === 'OPEN' && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Input aria-label="Note" placeholder={urgent ? 'Note (needed to dismiss)' : 'Note (optional)'} value={note} onChange={(e) => setNote(e.target.value)} className="min-w-[180px] flex-1" />
            <Button size="sm" variant="accent" loading={m.isPending && m.variables === 'BOOK_DOCTOR'} onClick={() => m.mutate('BOOK_DOCTOR')}><Stethoscope className="h-4 w-4" /> Talk to a doctor</Button>
            <Button size="sm" variant="secondary" loading={m.isPending && m.variables === 'ACKNOWLEDGE'} onClick={() => m.mutate('ACKNOWLEDGE')}><CheckCircle2 className="h-4 w-4" /> Seen</Button>
            <Button size="sm" variant="ghost" disabled={urgent && !note.trim()} loading={m.isPending && m.variables === 'DISMISS'} onClick={() => m.mutate('DISMISS')}><XCircle className="h-4 w-4" /> Dismiss</Button>
          </div>
        )}
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      </CardBody>
    </Card>
  );
}

function Inner() {
  const [status, setStatus] = useState('OPEN');
  const q = useQuery({ queryKey: ['iot', 'alerts', status], queryFn: () => api<{ counts: Record<string, number>; items: HealthAlertRow[] }>(`/iot/alerts?status=${status}`) });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-slate-600">{q.data?.counts.OPEN ?? 0} open alert{(q.data?.counts.OPEN ?? 0) === 1 ? '' : 's'}</p>
        <Select aria-label="Show" value={status} onChange={(e) => setStatus(e.target.value)} className="w-40"><option value="OPEN">Open</option><option value="ACKNOWLEDGED">Reviewed</option><option value="DISMISSED">Dismissed</option><option value="ALL">All</option></Select>
      </div>
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.items.length ? <EmptyState icon={<BellOff />} title={status === 'OPEN' ? 'No open alerts' : 'Nothing here'} description="Alerts appear when a device reading is outside the usual screening range." /> : (
        <div className="space-y-3">{q.data.items.map((a) => <AlertCard key={a.id} a={a} />)}</div>
      )}
      <AiNote>Alerts are screening flags from your own devices, not a diagnosis. Only you see them. Repeated readings of the same kind within a day are grouped into one alert.</AiNote>
    </div>
  );
}

export default function HealthAlertReviewPage() {
  return <AiShell title="Device alerts" description="Readings outside the usual range. Decide what to do: talk to a doctor, mark as seen, or dismiss with a note."><Inner /></AiShell>;
}

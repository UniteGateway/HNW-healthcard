'use client';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, XCircle } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Field, LoadingBlock, Modal, PageHeader, Textarea } from '@hnw/ui';
import { LAB_SLOT_LABEL, type LabSlotKind } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtTime } from '@/lib/format';
import { cn } from '@hnw/ui';
import { useOrg } from '../../org-context';
import { LabTabs } from '../lab-tabs';
import { istToday } from '../lab-data';

interface CalSlot { id: string; kind: LabSlotKind; startsAt: string; endsAt: string; capacity: number; booked: number; memberFree: number; freeBooked: number; cancelled: boolean }
const DAY = 86_400_000;
const dayKey = (d: string) => new Date(new Date(d).getTime() + 330 * 60_000).toISOString().slice(0, 10);

export default function LabCalendar() {
  const { org, canAdmin } = useOrg();
  const qc = useQueryClient();
  const [from, setFrom] = useState(istToday());
  const [cancel, setCancel] = useState<CalSlot | null>(null);
  const [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['lab', org.id, 'calendar', from], queryFn: () => api<CalSlot[]>(`/orgs/${org.id}/lab/calendar${qs({ from, days: 7 })}`) });
  const m = useMutation({ mutationFn: () => api(`/orgs/${org.id}/lab/slots/${cancel!.id}/cancel`, { method: 'POST', body: { reason } }), onSuccess: () => { setCancel(null); setReason(''); qc.invalidateQueries({ queryKey: ['lab', org.id] }); } });
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(new Date(`${from}T00:00:00Z`).getTime() + i * DAY).toISOString().slice(0, 10)), [from]);
  const shift = (n: number) => setFrom(new Date(new Date(`${from}T00:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10));
  return (
    <div>
      <PageHeader eyebrow="Laboratory" title="Calendar" description="Places booked in each slot for the week. Gold shows places kept for the member benefit." />
      <LabTabs orgId={org.id} />
      <div className="mb-4 flex items-center gap-2"><Button size="sm" variant="secondary" aria-label="Previous week" onClick={() => shift(-7)}><ChevronLeft className="h-4 w-4" /></Button><span className="text-sm font-medium text-navy">Week from {from}</span><Button size="sm" variant="secondary" aria-label="Next week" onClick={() => shift(7)}><ChevronRight className="h-4 w-4" /></Button></div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No slots this week" description="Open slots from Free slot allocation." /> : (
        <div className="grid gap-3 md:grid-cols-7">
          {days.map((d) => {
            const list = q.data!.filter((s) => dayKey(s.startsAt) === d);
            return (
              <div key={d} className="rounded-2xl bg-white p-3 shadow-card ring-1 ring-navy-100/60">
                <p className="mb-2 text-sm font-semibold text-navy">{new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</p>
                <div className="space-y-1.5">
                  {list.length === 0 && <p className="text-xs text-slate-400">No slots</p>}
                  {list.map((s) => (
                    <div key={s.id} className={cn('rounded-lg border p-2 text-xs', s.cancelled ? 'border-dashed border-slate-200 text-slate-400 line-through' : s.booked >= s.capacity ? 'border-orange-200 bg-orange-50' : 'border-navy-100')}>
                      <div className="flex items-center justify-between"><span className="font-semibold">{fmtTime(s.startsAt)}</span>{canAdmin && !s.cancelled && new Date(s.startsAt).getTime() > Date.now() && <button aria-label={`Cancel slot ${fmtTime(s.startsAt)}`} onClick={() => setCancel(s)} className="text-slate-400 hover:text-red-600"><XCircle className="h-3.5 w-3.5" /></button>}</div>
                      <p className="text-slate-500">{LAB_SLOT_LABEL[s.kind]}</p>
                      <p>{s.booked}/{s.capacity} booked {s.memberFree > 0 && <Badge tone="gold">{s.freeBooked}/{s.memberFree} free</Badge>}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Modal open={!!cancel} onClose={() => setCancel(null)} title="Cancel this slot?" footer={<><Button variant="ghost" onClick={() => setCancel(null)}>Back</Button><Button variant="danger" disabled={reason.trim().length < 3 || m.isPending} onClick={() => m.mutate()}>Cancel slot</Button></>}>
        <p className="mb-3 text-sm text-slate-600">{cancel?.booked ? `${cancel.booked} booking(s) will be cancelled and refunded, and members notified.` : 'Nobody has booked it yet.'}</p>
        <Field label="Reason" htmlFor="cr" required><Textarea id="cr" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}

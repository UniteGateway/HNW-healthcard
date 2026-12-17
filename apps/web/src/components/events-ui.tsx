'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, MapPin, Ticket } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, LoadingBlock, Modal, Notice } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { IMG } from '@/components/visuals';
import type { EventView } from '@/components/community-ui';
import { useData } from '@/components/wellness-ui';

function Register({ ev, onClose }: { ev: EventView; onClose: () => void }) {
  const qc = useQueryClient();
  const [ok, setOk] = useState(false);
  const m = useMutation({ mutationFn: () => api<{ code: string }>(`/community/events/${ev.id}/register`, { method: 'POST', body: { consent: ok } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['comm'] }) });
  return (
    <Modal open onClose={onClose} title={m.isSuccess ? 'You’re registered' : 'Register'} footer={m.isSuccess ? <Link href={`/community/event-ticket?code=${m.data.code}`} className="rounded-full bg-navy px-4 py-2 text-sm font-semibold text-white">View ticket</Link> : <><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" disabled={!ok} loading={m.isPending} onClick={() => m.mutate()}>Confirm</Button></>}>
      {m.isSuccess ? <p className="text-sm text-slate-700">Your ticket <span className="font-semibold">{m.data.code}</span> is saved in My tickets. Show its QR code at the entrance.</p> : (
        <div className="space-y-3 text-sm">
          <p className="font-semibold text-navy">{ev.title}</p>
          <p className="text-slate-600">{ev.startsAt && fmtDateTime(ev.startsAt)} · {ev.location ?? ev.city}</p>
          {ev.healthCamp && <Notice tone="info">Screening camps give a quick check, not a diagnosis. Anything that needs attention will be referred to a doctor.</Notice>}
          <label className="flex gap-2"><input type="checkbox" className="mt-1" checked={ok} onChange={(e) => setOk(e.target.checked)} /> Share my name, email and phone with the event organiser for this registration.</label>
          {m.error && <Notice tone="warning">{(m.error as ApiError).message}</Notice>}
        </div>
      )}
    </Modal>
  );
}

export function EventList({ camps }: { camps?: boolean }) {
  const q = useData<EventView[]>(`/community/events${camps ? '?camps=1' : ''}`, 'comm');
  const [pick, setPick] = useState<EventView | null>(null);
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState title={camps ? 'No health camps scheduled' : 'No events scheduled'} description="New events are added regularly." />;
  return (
    <>
      <div className="grid gap-5 md:grid-cols-2">
        {q.data!.map((e) => {
          const full = !!e.capacity && e.taken >= e.capacity;
          return (
            <Card key={e.id} className={`overflow-hidden ${e.past ? 'opacity-70' : ''}`}>
              <div className="relative h-36 bg-soft"><Image src={e.image ?? (e.healthCamp ? IMG.doctorClinic : IMG.community)} alt="" fill sizes="(min-width:768px) 50vw, 100vw" className="object-cover" /></div>
              <CardBody className="space-y-2">
                <p className="flex flex-wrap gap-2">{e.healthCamp && <Badge tone="success">Health camp</Badge>}{e.past && <Badge tone="neutral">Past</Badge>}{e.ticket && <Badge tone="info">Registered</Badge>}</p>
                <h2 className="font-semibold text-navy">{e.title}</h2>
                <p className="text-sm text-slate-600">{e.summary}</p>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500"><span className="flex items-center gap-1"><CalendarDays className="h-4 w-4" />{e.startsAt ? fmtDateTime(e.startsAt) : 'Date to be confirmed'}</span><span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{e.location ?? e.city}</span></p>
                {e.capacity && <p className="text-xs text-slate-500">{Math.max(0, e.capacity - e.taken)} of {e.capacity} places left</p>}
                {e.ticket ? <Link href={`/community/event-ticket?code=${e.ticket}`} className="inline-flex items-center gap-1 text-sm font-semibold text-orange-600 hover:underline"><Ticket className="h-4 w-4" /> View ticket</Link>
                  : !e.past && <Button size="sm" variant="accent" disabled={full} onClick={() => setPick(e)}>{full ? 'Full' : 'Register'}</Button>}
              </CardBody>
            </Card>
          );
        })}
      </div>
      {pick && <Register ev={pick} onClose={() => setPick(null)} />}
    </>
  );
}

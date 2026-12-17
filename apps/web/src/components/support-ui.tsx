'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, ArrowRight, CheckCircle2, Send, Star } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingBlock, Modal, Notice, Textarea, cn } from '@hnw/ui';
import { TICKET_CATEGORY_LABEL, TICKET_KIND_LABEL, TICKET_STATUS_LABEL, type TicketStatus } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, fmtDateTime } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { STATUS_TONE, type TicketDetail, type TicketSummary } from '@/lib/support';

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{TICKET_STATUS_LABEL[status]}</Badge>;
}

export function TicketList({ tickets, hrefBase = '/support/tickets', empty, staff }: { tickets: TicketSummary[]; hrefBase?: string; empty?: React.ReactNode; staff?: boolean }) {
  if (!tickets.length) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;
  return (
    <div className="space-y-2">
      {tickets.map((t) => (
        <Link key={t.id} href={`${hrefBase}/${t.id}`} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:shadow-lift">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-navy">{t.subject} <span className="font-mono text-xs font-normal text-slate-500">{t.code}</span></p>
            <p className="text-sm text-slate-600">{TICKET_KIND_LABEL[t.kind]} · {TICKET_CATEGORY_LABEL[t.category]}{staff && t.member ? ` · ${t.member.name}` : ''} · updated {ago(t.lastMessageAt)}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <TicketStatusBadge status={t.status} />
              {staff && !t.lastFromStaff && ['OPEN', 'IN_PROGRESS'].includes(t.status) && <Badge tone="orange">Needs reply</Badge>}
              {!staff && t.lastFromStaff && t.status !== 'CLOSED' && <Badge tone="orange">New reply</Badge>}
              {(t.responseOverdue || t.resolutionOverdue) && <Badge tone="danger"><AlarmClock className="mr-1 inline h-3 w-3" />Overdue</Badge>}
              {staff && t.assignedTo && <Badge tone="neutral">{t.assignedTo}</Badge>}
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
      ))}
    </div>
  );
}

export function Deadlines({ t }: { t: TicketSummary }) {
  return (
    <div className="grid gap-2 text-sm sm:grid-cols-2">
      <div className={cn('rounded-xl p-3', t.responseOverdue ? 'bg-red-50 text-red-800' : 'bg-navy-50/60')}>
        <p className="text-xs uppercase tracking-wide text-slate-500">{t.kind === 'GRIEVANCE' ? 'Acknowledge by' : 'First reply by'}</p>
        <p className="font-semibold">{fmtDateTime(t.respondBy)}</p>
        <p className="text-xs">{t.firstResponseAt ? `Replied ${fmtDateTime(t.firstResponseAt)}` : t.responseOverdue ? 'Overdue' : 'Waiting'}</p>
      </div>
      <div className={cn('rounded-xl p-3', t.resolutionOverdue ? 'bg-red-50 text-red-800' : 'bg-navy-50/60')}>
        <p className="text-xs uppercase tracking-wide text-slate-500">Resolve by</p>
        <p className="font-semibold">{fmtDateTime(t.resolveBy)}</p>
        <p className="text-xs">{t.resolvedAt ? `Resolved ${fmtDateTime(t.resolvedAt)}` : t.resolutionOverdue ? 'Overdue' : 'In progress'}</p>
      </div>
    </div>
  );
}

/** The conversation for one request, with reply box and member/staff actions. Updates live. */
export function TicketThread({ id, compact }: { id: string; compact?: boolean }) {
  useRealtime();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['support', 'ticket', id], queryFn: () => api<TicketDetail>(`/support/tickets/${id}`), refetchInterval: 15_000 });
  const [msg, setMsg] = useState('');
  const [resolve, setResolve] = useState(false);
  const [note, setNote] = useState('');
  const [stars, setStars] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const refresh = (d: TicketDetail) => { qc.setQueryData(['support', 'ticket', id], d); qc.invalidateQueries({ queryKey: ['support', 'list'] }); };
  const send = useMutation({ mutationFn: () => api<TicketDetail>(`/support/tickets/${id}/messages`, { method: 'POST', body: { message: msg } }), onSuccess: (d) => { setMsg(''); refresh(d); } });
  const status = useMutation({ mutationFn: (b: { status: TicketStatus; note?: string }) => api<TicketDetail>(`/support/tickets/${id}/status`, { method: 'POST', body: b }), onSuccess: (d) => { setResolve(false); setNote(''); refresh(d); } });
  const rate = useMutation({ mutationFn: () => api(`/support/tickets/${id}/rating`, { method: 'POST', body: { rating: stars } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['support', 'ticket', id] }) });
  const count = q.data?.messages.length ?? 0;
  useEffect(() => { if (compact) end.current?.scrollIntoView({ block: 'nearest' }); }, [count, compact]);
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const t = q.data!;
  const staff = t.viewer === 'staff';
  const err = (send.error ?? status.error ?? rate.error) as Error | null;
  return (
    <div className="space-y-4">
      <div className={cn('space-y-3 overflow-y-auto rounded-2xl bg-soft p-4', compact ? 'max-h-[420px]' : '')} aria-live="polite">
        {t.messages.map((m) => m.system ? (
          <p key={m.id} className="text-center text-xs text-slate-500">{m.body} · {fmtDateTime(m.at)}</p>
        ) : (
          <div key={m.id} className={cn('flex', m.fromStaff === staff ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-sm', m.fromStaff === staff ? 'bg-navy text-white' : 'bg-white text-navy ring-1 ring-navy-100')}>
              <p className="whitespace-pre-line">{m.body}</p>
              <p className={cn('mt-1 text-[11px]', m.fromStaff === staff ? 'text-white/60' : 'text-slate-500')}>{m.author} · {fmtDateTime(m.at)}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {err && <Notice tone="danger">{err.message}</Notice>}
      {t.canReply ? (
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (msg.trim()) send.mutate(); }}>
          <Textarea aria-label="Your message" rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={staff ? 'Reply to the member' : 'Write a message'} className="flex-1" onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && compact) { e.preventDefault(); if (msg.trim()) send.mutate(); } }} />
          <Button type="submit" disabled={!msg.trim()} loading={send.isPending} aria-label="Send"><Send className="h-4 w-4" /></Button>
        </form>
      ) : <Notice tone="info">This request is closed. Start a new one if you still need help.</Notice>}
      <div className="flex flex-wrap gap-2">
        {staff && t.status !== 'CLOSED' && t.status !== 'RESOLVED' && <Button size="sm" onClick={() => setResolve(true)}><CheckCircle2 className="h-4 w-4" /> Resolve</Button>}
        {staff && ['OPEN', 'IN_PROGRESS'].includes(t.status) && <Button size="sm" variant="secondary" onClick={() => status.mutate({ status: 'AWAITING_MEMBER' })}>Waiting for member</Button>}
        {staff && t.status === 'RESOLVED' && <Button size="sm" variant="secondary" onClick={() => status.mutate({ status: 'CLOSED' })}>Close</Button>}
        {!staff && t.status !== 'CLOSED' && <Button size="sm" variant="secondary" onClick={() => status.mutate({ status: 'CLOSED' })}>{t.status === 'RESOLVED' ? 'Close — my problem is solved' : 'Close request'}</Button>}
        {!staff && t.status === 'RESOLVED' && <Button size="sm" variant="ghost" onClick={() => status.mutate({ status: 'OPEN' })}>It is not solved — reopen</Button>}
      </div>
      {t.canRate && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <span className="text-sm text-navy">How did we do?</span>
          <div className="flex gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setStars(n)}><Star className={cn('h-6 w-6', n <= stars ? 'fill-gold text-gold' : 'text-slate-300')} /></button>)}
          </div>
          <Button size="sm" disabled={!stars} loading={rate.isPending} onClick={() => rate.mutate()}>Send rating</Button>
        </Card>
      )}
      <Modal open={resolve} onClose={() => setResolve(false)} title="Resolve this request" footer={<><Button variant="ghost" onClick={() => setResolve(false)}>Back</Button><Button disabled={note.trim().length < 5} loading={status.isPending} onClick={() => status.mutate({ status: 'RESOLVED', note })}>Resolve</Button></>}>
        <p className="mb-2 text-sm text-slate-600">Tell the member what was done. They can reopen it if the problem continues.</p>
        <Textarea aria-label="Resolution" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </div>
  );
}

/** New request / grievance / chat form. */
export function NewTicketForm({ kind, onCreated, defaultCategory }: { kind: 'TICKET' | 'GRIEVANCE' | 'CHAT'; onCreated: (t: TicketDetail) => void; defaultCategory?: string }) {
  const [f, setF] = useState({ category: defaultCategory ?? '', subject: '', message: '', reference: '' });
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => api<TicketDetail>('/support/tickets', { method: 'POST', body: { kind, category: f.category, subject: f.subject, message: f.message, reference: f.reference || undefined } }),
    onSuccess: (t) => { qc.invalidateQueries({ queryKey: ['support'] }); onCreated(t); },
  });
  const ok = f.category && f.subject.trim().length >= 5 && f.message.trim().length >= 10;
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (ok) m.mutate(); }}>
      <label className="text-sm"><span className="mb-1 block font-medium text-navy">What is it about? *</span>
        <select className="h-11 w-full rounded-xl border border-navy-100 bg-white px-3" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Category">
          <option value="">Choose</option>{Object.entries(TICKET_CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="text-sm"><span className="mb-1 block font-medium text-navy">Booking or order code</span>
        <input className="h-11 w-full rounded-xl border border-navy-100 px-3 font-mono" placeholder="Optional, e.g. HNW-LB-900003" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} aria-label="Booking or order code" />
      </label>
      <label className="text-sm sm:col-span-2"><span className="mb-1 block font-medium text-navy">Subject *</span>
        <input className="h-11 w-full rounded-xl border border-navy-100 px-3" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} aria-label="Subject" maxLength={120} />
      </label>
      <label className="text-sm sm:col-span-2"><span className="mb-1 block font-medium text-navy">{kind === 'GRIEVANCE' ? 'Describe your complaint *' : 'How can we help? *'}</span>
        <Textarea rows={4} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} aria-label="Message" maxLength={4000} />
        <span className="mt-1 block text-xs text-slate-500">Don&apos;t include card numbers, passwords or one-time codes. Messages are encrypted.</span>
      </label>
      {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as Error).message}</Notice>}
      <div className="sm:col-span-2"><Button type="submit" variant="accent" disabled={!ok} loading={m.isPending}>{kind === 'GRIEVANCE' ? 'File grievance' : kind === 'CHAT' ? 'Start chat' : 'Send request'}</Button></div>
    </form>
  );
}

/** Code, subject, status and deadlines for one request. Staff also see the member and the assignee. */
export function TicketHeader({ t, staff }: { t: TicketSummary; staff?: boolean }) {
  return (
    <div className="space-y-4">
      <div>
        <p className="font-mono text-sm text-slate-500">{t.code} {t.isDemo && <Badge tone="neutral">Sample data</Badge>}</p>
        <h1 className="text-2xl font-semibold text-navy">{t.subject}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <TicketStatusBadge status={t.status} />{TICKET_KIND_LABEL[t.kind]} · {TICKET_CATEGORY_LABEL[t.category]}{t.reference ? ` · ${t.reference}` : ''}
          {staff && t.member && <span>· {t.member.name} ({t.member.email})</span>}
          {staff && <Badge tone={t.assignedTo ? 'neutral' : 'orange'}>{t.assignedTo ? `Assigned: ${t.assignedTo}` : 'Unassigned'}</Badge>}
        </div>
      </div>
      <Deadlines t={t} />
    </div>
  );
}

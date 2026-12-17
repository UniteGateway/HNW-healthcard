'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Notice, Select, Textarea } from '@hnw/ui';
import { SAFEGUARDING_CATEGORY_LABEL, type SafeguardingCategory } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { Concern } from '@/lib/bsquare';

export const CONCERN_TONE: Record<string, 'danger' | 'warning' | 'info' | 'neutral'> = { OPEN: 'danger', ACKNOWLEDGED: 'warning', REFERRED: 'info', CLOSED: 'neutral' };

export function ConcernUpdate({ concern, path, invalidate, onDone }: { concern: Concern; path: string; invalidate: unknown[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ status: concern.status === 'OPEN' ? 'ACKNOWLEDGED' : 'REFERRED', note: '', referredTo: '' });
  const m = useMutation({ mutationFn: () => api(path, { method: 'POST', body: { status: f.status, note: f.note, ...(f.referredTo ? { referredTo: f.referredTo } : {}) } }), onSuccess: () => { qc.invalidateQueries({ queryKey: invalidate }); onDone(); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="New status" htmlFor="us"><Select id="us" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="ACKNOWLEDGED">Acknowledged</option><option value="REFERRED">Referred to an authority</option><option value="CLOSED">Closed</option></Select></Field>
      {f.status === 'REFERRED' && <Field label="Referred to" htmlFor="ur" hint="For example police, SJPU, Childline or the Child Welfare Committee"><Input id="ur" value={f.referredTo} onChange={(e) => setF({ ...f, referredTo: e.target.value })} required /></Field>}
      <Field label="Note" htmlFor="un"><Textarea id="un" rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} required minLength={3} /></Field>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending}>Save update</Button>
    </form>
  );
}

export function ConcernCard({ c, onUpdate }: { c: Concern; onUpdate?: () => void }) {
  return (
    <Card>
      <CardHeader title={<span className="flex flex-wrap items-center gap-2">{c.code} · {SAFEGUARDING_CATEGORY_LABEL[c.category as SafeguardingCategory]}{c.immediateDanger && <Badge tone="danger">Urgent</Badge>}{c.mandatoryReport && <Badge tone="warning">POCSO</Badge>}</span>} description={`${c.school ? `${c.school} · ` : ''}Reported ${fmtDateTime(c.createdAt)}${c.childRef ? ` · student ${c.childRef}` : ''}`} action={<Badge tone={CONCERN_TONE[c.status]}>{c.status.toLowerCase()}</Badge>} />
      <CardBody className="space-y-3 text-sm">
        <p className="whitespace-pre-line text-slate-700">{c.description}</p>
        {c.referredTo && <p><span className="text-slate-500">Referred to:</span> {c.referredTo}</p>}
        <ol className="space-y-1 border-l-2 border-navy-100 pl-3 text-xs text-slate-500">{c.history.map((h, i) => <li key={i}><span className="font-medium text-slate-700">{h.status.toLowerCase()}</span> · {fmtDateTime(h.at)} · {h.note}{h.referredTo && ` (to ${h.referredTo})`}</li>)}</ol>
        {onUpdate && c.status !== 'CLOSED' && <Button size="sm" variant="secondary" onClick={onUpdate}>Update</Button>}
      </CardBody>
    </Card>
  );
}


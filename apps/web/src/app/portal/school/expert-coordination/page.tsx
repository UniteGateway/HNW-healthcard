'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Phone, Send, Stethoscope } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { CAMP_STATUS_LABEL, NOTICE_KINDS } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago, fmtDate } from '@/lib/format';
import { noticeLabel, useSchool, type Camp, type Notice as SchoolNotice } from '@/lib/bsquare';
import { SchoolHeader, useSchoolOrg } from '@/components/bsquare-ui';

function NoticeForm({ orgId, classes }: { orgId: string; classes: string[] }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ title: '', body: '', kind: 'GENERAL' as (typeof NOTICE_KINDS)[number], eventOn: '', classes: [] as string[] });
  const m = useMutation({ mutationFn: () => api<{ recipients: number }>(`/schools/${orgId}/notices`, { method: 'POST', body: { title: f.title, body: f.body, kind: f.kind, classes: f.classes, ...(f.eventOn ? { eventOn: f.eventOn } : {}) } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['school', orgId] }); setF({ title: '', body: '', kind: 'GENERAL', eventOn: '', classes: [] }); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Title" htmlFor="nt" className="sm:col-span-2"><Input id="nt" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} maxLength={120} /></Field>
        <Field label="Type" htmlFor="nk"><Select id="nk" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>{NOTICE_KINDS.map((k) => <option key={k} value={k}>{noticeLabel(k)}</option>)}</Select></Field>
      </div>
      <Field label="Message" htmlFor="nb" hint="Never include a child’s health details in a notice."><Textarea id="nb" rows={4} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required minLength={3} maxLength={2000} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date (optional, adds to parents’ calendar)" htmlFor="ne"><Input id="ne" type="date" value={f.eventOn} onChange={(e) => setF({ ...f, eventOn: e.target.value })} /></Field>
        <Field label="Classes (none = whole school)" htmlFor="ncl"><Select id="ncl" multiple value={f.classes} onChange={(e) => setF({ ...f, classes: [...e.target.selectedOptions].map((o) => o.value) })} className="h-24">{classes.map((c) => <option key={c}>{c}</option>)}</Select></Field>
      </div>
      {m.data && <p className="text-sm text-emerald-700">Sent to {m.data.recipients} {m.data.recipients === 1 ? 'parent' : 'parents'} who agreed to school notices.</p>}
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending}><Send className="h-4 w-4" /> Send notice</Button>
    </form>
  );
}

export default function ExpertsPage() {
  const { org, canOperate } = useSchoolOrg();
  const camps = useSchool<{ camps: Camp[] }>(org.id, 'camps');
  const notices = useSchool<{ notices: Array<SchoolNotice & { createdAt: string }> }>(org.id, 'notices');
  const consents = useSchool<{ classes: Array<{ classSection: string }> }>(org.id, 'consents');
  const providers = [...new Map((camps.data?.camps ?? []).map((c) => [c.provider.displayName, { ...c.provider, camps: (camps.data?.camps ?? []).filter((x) => x.provider.displayName === c.provider.displayName) }])).values()];
  return (
    <div className="space-y-6">
      <SchoolHeader title="Experts & notices" description="Your camp providers and messages to parents." />
      <Card>
        <CardHeader title="Camp providers" description="Verified hospitals, clinics and labs your school has worked with." />
        <CardBody>
          {camps.isLoading ? <LoadingBlock rows={3} /> : providers.length ? (
            <ul className="grid gap-3 md:grid-cols-2">{providers.map((p) => (
              <li key={p.displayName} className="rounded-2xl bg-soft p-4 text-sm">
                <p className="flex items-center gap-2 font-semibold text-navy"><Stethoscope className="h-4 w-4 text-sky-600" />{p.displayName}</p>
                <p className="mt-1 flex flex-wrap gap-3 text-slate-600"><a href={`tel:${p.contactPhone}`} className="inline-flex items-center gap-1 text-orange-600"><Phone className="h-3.5 w-3.5" />{p.contactPhone}</a><span>{p.contactEmail}</span></p>
                <ul className="mt-2 space-y-1">{p.camps.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-2">{fmtDate(c.date)} · {c.title} <Badge tone={c.status === 'CONFIRMED' ? 'success' : c.status === 'REQUESTED' ? 'warning' : 'neutral'}>{CAMP_STATUS_LABEL[c.status as keyof typeof CAMP_STATUS_LABEL]}</Badge></li>)}</ul>
              </li>
            ))}</ul>
          ) : <p className="text-sm text-slate-500">No providers yet. Plan a camp to invite one.</p>}
        </CardBody>
      </Card>
      {canOperate && <Card><CardHeader title="Send a notice to parents" description="Delivered in the HNW app to parents who agreed to school notices." /><CardBody><NoticeForm orgId={org.id} classes={(consents.data?.classes ?? []).map((c) => c.classSection)} /></CardBody></Card>}
      <Card>
        <CardHeader title="Sent notices" />
        <CardBody>
          {notices.isLoading ? <LoadingBlock rows={3} /> : notices.data?.notices.length ? <ul className="space-y-3">{notices.data.notices.map((n) => (
            <li key={n.id} className="rounded-2xl bg-soft p-4 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-navy"><Megaphone className="h-4 w-4 text-orange" />{n.title}<Badge tone="neutral">{noticeLabel(n.kind)}</Badge></p>
              <p className="mt-1 whitespace-pre-line text-slate-700">{n.body}</p>
              <p className="mt-1 text-xs text-slate-500">{ago(n.createdAt)}{n.eventOn && ` · on ${fmtDate(n.eventOn)}`} · {n.classes.length ? `classes ${n.classes.join(', ')}` : 'whole school'}</p>
            </li>
          ))}</ul> : <p className="text-sm text-slate-500">No notices sent.</p>}
        </CardBody>
      </Card>
    </div>
  );
}

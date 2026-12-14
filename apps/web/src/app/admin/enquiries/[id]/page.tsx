'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Lock } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, LoadingBlock, Notice, PageHeader, Textarea } from '@hnw/ui';
import { CONTACT_TOPIC_LABEL, ENQUIRY_KIND_LABEL, type EnquiryKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { StateBadge } from '@/components/admin-ui';

interface E { id: string; code: string; kind: EnquiryKind; topic: string | null; city: string | null; organisation: string | null; employees: string | null; status: string; note: string | null; createdAt: string; closedAt: string | null; isDemo: boolean; content: { title: string; kind: string; slug: string; startsAt: string | null } | null; contact: { name: string; email: string; phone: string | null; message: string; link: string | null } }

export default function Enquiry({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'enquiry', id], queryFn: () => api<E>(`/admin/enquiries/${id}`) });
  const [note, setNote] = useState('');
  const m = useMutation({ mutationFn: (status: string) => api(`/admin/enquiries/${id}/status`, { body: { status, note: note || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'enquiry', id] }); qc.invalidateQueries({ queryKey: ['admin', 'enquiries'] }); setNote(''); } });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data!;
  return (
    <div className="space-y-6">
      <Link href="/admin/enquiries" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy"><ArrowLeft className="h-4 w-4" aria-hidden />All enquiries</Link>
      <PageHeader eyebrow={ENQUIRY_KIND_LABEL[e.kind]} title={e.code} description={`Received ${fmtDateTime(e.createdAt)}`} actions={<StateBadge state={e.status} />} />
      <Notice tone="info"><span className="inline-flex items-center gap-1.5"><Lock className="h-4 w-4" aria-hidden />Opening this enquiry was recorded in the audit log. Reply from the shared HNW mailbox, not a personal one.</span></Notice>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader title="Message" />
          <CardBody className="space-y-4 text-sm">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div><dt className="text-slate-500">Name</dt><dd className="font-medium text-navy">{e.contact.name}</dd></div>
              <div><dt className="text-slate-500">Email</dt><dd><a href={`mailto:${e.contact.email}?subject=${encodeURIComponent(`Re: ${e.code}`)}`} className="text-navy underline">{e.contact.email}</a></dd></div>
              <div><dt className="text-slate-500">Mobile</dt><dd>{e.contact.phone ?? '—'}</dd></div>
              <div><dt className="text-slate-500">City</dt><dd>{e.city ?? '—'}</dd></div>
              {e.topic && <div><dt className="text-slate-500">Topic</dt><dd>{CONTACT_TOPIC_LABEL[e.topic as keyof typeof CONTACT_TOPIC_LABEL] ?? e.topic}</dd></div>}
              {e.organisation && <div><dt className="text-slate-500">Organisation</dt><dd>{e.organisation} · {e.employees} employees</dd></div>}
              {e.content && <div className="sm:col-span-2"><dt className="text-slate-500">{e.kind === 'EVENT' ? 'Event' : 'Job'}</dt><dd>{e.content.title}{e.content.startsAt ? ` · ${fmtDateTime(e.content.startsAt)}` : ''}</dd></div>}
              {e.contact.link && <div className="sm:col-span-2"><dt className="text-slate-500">CV or profile link</dt><dd><a href={e.contact.link} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-navy underline">{e.contact.link}</a></dd></div>}
            </dl>
            {e.contact.message && <div className="whitespace-pre-wrap rounded-xl bg-soft p-4 text-slate-700">{e.contact.message}</div>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Handling" />
          <CardBody className="space-y-3">
            {e.note && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600"><span className="font-medium">Note:</span> {e.note}</p>}
            <Field label="Internal note" htmlFor="enq-note" hint="Not sent to the person."><Textarea id="enq-note" rows={3} maxLength={500} value={note} onChange={(ev) => setNote(ev.target.value)} /></Field>
            {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
            <div className="flex flex-wrap gap-2">
              {e.status !== 'IN_PROGRESS' && e.status !== 'CLOSED' && <Button variant="secondary" loading={m.isPending} onClick={() => m.mutate('IN_PROGRESS')}>Take it</Button>}
              {e.status !== 'CLOSED' ? <Button variant="accent" loading={m.isPending} onClick={() => m.mutate('CLOSED')}>Mark as closed</Button> : <Button variant="secondary" loading={m.isPending} onClick={() => m.mutate('IN_PROGRESS')}>Reopen</Button>}
            </div>
            {e.closedAt && <p className="text-xs text-slate-500">Closed {fmtDateTime(e.closedAt)}</p>}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

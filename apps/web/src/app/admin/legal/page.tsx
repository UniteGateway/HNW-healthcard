'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Select, Table, Td, Textarea } from '@hnw/ui';
import { LEGAL_SLUGS, LEGAL_TITLES, parseLegalBody, type LegalSlug } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';

interface Row { id: string; slug: LegalSlug; version: number; title: string; status: 'DRAFT' | 'PUBLISHED' | 'RETIRED'; summary: string | null; effectiveAt: string | null; updatedAt: string; acceptances: number }
interface Full extends Row { body: string }

function Editor({ id, onDone }: { id: string; onDone: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'legal', id], queryFn: () => api<Full>(`/admin/legal/${id}`) });
  const [f, setF] = useState<{ title: string; body: string; summary: string } | null>(null);
  const v = f ?? (q.data ? { title: q.data.title, body: q.data.body, summary: q.data.summary ?? '' } : null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin', 'legal'] }); };
  const save = useMutation({ mutationFn: () => api(`/admin/legal/${id}`, { method: 'PATCH', body: v }), onSuccess: refresh });
  const publish = useMutation({ mutationFn: async () => { await api(`/admin/legal/${id}`, { method: 'PATCH', body: v }); return api(`/admin/legal/${id}/publish`, { method: 'POST' }); }, onSuccess: () => { refresh(); onDone(); } });
  const discard = useMutation({ mutationFn: () => api(`/admin/legal/${id}`, { method: 'DELETE' }), onSuccess: () => { refresh(); onDone(); } });
  if (q.isLoading || !v) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  return (
    <Card>
      <CardHeader title={`${LEGAL_TITLES[d.slug]} — draft version ${d.version}`} description="Blank line between paragraphs. Start a line with “- ” for a bullet, “## ” for a heading." />
      <CardBody className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <Field label="Title" htmlFor="lt"><Input id="lt" value={v.title} onChange={(e) => setF({ ...v, title: e.target.value })} /></Field>
          <Field label="What changed (shown to members asked to accept)" htmlFor="ls" hint={d.version > 1 ? 'Required for a new version.' : undefined}><Input id="ls" value={v.summary} onChange={(e) => setF({ ...v, summary: e.target.value })} /></Field>
          <Field label="Text" htmlFor="lb"><Textarea id="lb" rows={18} value={v.body} onChange={(e) => setF({ ...v, body: e.target.value })} /></Field>
          {(save.error || publish.error || discard.error) && <Notice tone="danger">{((save.error || publish.error || discard.error) as Error).message}</Notice>}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={save.isPending} onClick={() => save.mutate()}>Save draft</Button>
            <Button loading={publish.isPending} onClick={() => publish.mutate()}>Publish version {d.version}</Button>
            <Button variant="ghost" loading={discard.isPending} onClick={() => discard.mutate()}>Discard draft</Button>
          </div>
          <p className="text-xs text-slate-500">Publishing replaces the current version at once. {['terms', 'privacy'].includes(d.slug) ? 'Signed-in members will be asked to accept it.' : ''} Get legal sign-off first.</p>
        </div>
        <div className="rounded-2xl bg-soft p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Preview</p>
          <h2 className="mt-2 text-xl font-bold text-navy">{v.title}</h2>
          <div className="mt-3 space-y-3 text-sm text-slate-700">{parseLegalBody(v.body).map((b, i) => b.type === 'ul' ? <ul key={i} className="list-disc pl-5">{b.items.map((x) => <li key={x}>{x}</li>)}</ul> : b.type === 'h' ? <h3 key={i} className="font-semibold text-navy">{b.text}</h3> : <p key={i}>{b.text}</p>)}</div>
        </div>
      </CardBody>
    </Card>
  );
}

export default function AdminLegal() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [slug, setSlug] = useState<LegalSlug>('terms');
  const q = useQuery({ queryKey: ['admin', 'legal'], queryFn: () => api<Row[]>('/admin/legal') });
  const start = useMutation({
    mutationFn: async () => {
      const cur = q.data?.find((r) => r.slug === slug && r.status === 'PUBLISHED');
      const body = cur ? (await api<Full>(`/admin/legal/${cur.id}`)).body : 'Write the document here.\n\nUse a blank line between paragraphs.';
      return api<Full>('/admin/legal', { body: { slug, title: cur?.title ?? LEGAL_TITLES[slug], body } });
    },
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ['admin', 'legal'] }); setEditing(d.id); },
  });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Website" title="Legal documents" description="Every version is kept. Published versions can’t be edited — start a new draft, then publish it. Members accept the current terms and privacy notice; each acceptance is recorded." />
      <Card>
        <CardBody className="flex flex-wrap items-end gap-2">
          <Field label="New draft of" htmlFor="ns"><Select id="ns" value={slug} onChange={(e) => setSlug(e.target.value as LegalSlug)}>{LEGAL_SLUGS.map((s) => <option key={s} value={s}>{LEGAL_TITLES[s]}</option>)}</Select></Field>
          <Button loading={start.isPending} onClick={() => start.mutate()}>Start draft</Button>
          {start.error && <Notice tone="danger" className="w-full">{(start.error as Error).message}</Notice>}
        </CardBody>
      </Card>
      {editing && <Editor id={editing} onDone={() => setEditing(null)} />}
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} /> : (
        <Card>
          <Table head={['Document', 'Version', 'Status', 'In effect from', 'Acceptances', '']}>
            {q.data!.map((r) => (
              <tr key={r.id}>
                <Td className="font-medium text-navy">{r.title}<p className="text-xs text-slate-500">{r.summary ?? ''}</p></Td>
                <Td>{r.version}</Td>
                <Td><Badge tone={r.status === 'PUBLISHED' ? 'success' : r.status === 'DRAFT' ? 'warning' : 'neutral'}>{r.status.toLowerCase()}</Badge></Td>
                <Td>{r.effectiveAt ? fmtDate(r.effectiveAt) : `edited ${fmtDateTime(r.updatedAt)}`}</Td>
                <Td>{r.acceptances}</Td>
                <Td>{r.status === 'DRAFT' ? <Button size="sm" variant="secondary" onClick={() => setEditing(r.id)}>Edit</Button> : <Link className="text-sm text-orange-600 underline" href={`/legal-and-privacy?doc=${r.slug}&version=${r.version}`}>View</Link>}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </div>
  );
}

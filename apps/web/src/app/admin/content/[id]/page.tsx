'use client';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Select, Textarea } from '@hnw/ui';
import { ARTICLE_CATEGORIES, CONTENT_IMAGES, CONTENT_KIND_LABEL, CONTENT_KINDS, EMPLOYMENT_TYPES, contentSchema, type ContentKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { humanize, toLocalInput } from '@/lib/format';
import { StateBadge } from '@/components/admin-ui';
import { CONTENT_PATH } from '@/components/site-ui';

type F = { kind: ContentKind; title: string; summary: string; body: string; category: string; city: string; image: string; startsAt: string; endsAt: string; location: string; capacity: string; employment: string; department: string; illustrative: boolean; consentRef: string };
const EMPTY: F = { kind: 'ARTICLE', title: '', summary: '', body: '', category: '', city: '', image: '', startsAt: '', endsAt: '', location: '', capacity: '', employment: '', department: '', illustrative: false, consentRef: '' };
interface Item extends Omit<F, 'startsAt' | 'endsAt' | 'capacity' | 'category' | 'city' | 'image' | 'location' | 'employment' | 'department' | 'consentRef'> { id: string; slug: string; status: string; category: string | null; city: string | null; image: string | null; startsAt: string | null; endsAt: string | null; location: string | null; capacity: number | null; employment: string | null; department: string | null; consentRef: string | null; _count: { enquiries: number } }

export default function ContentEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const isNew = id === 'new';
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'content', 'item', id], queryFn: () => api<Item>(`/admin/content/${id}`), enabled: !isNew });
  const [f, setF] = useState<F>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    const c = q.data;
    if (c) setF({ kind: c.kind, title: c.title, summary: c.summary, body: c.body, category: c.category ?? '', city: c.city ?? '', image: c.image ?? '', startsAt: c.startsAt ? toLocalInput(new Date(c.startsAt)) : '', endsAt: c.endsAt ? toLocalInput(new Date(c.endsAt)) : '', location: c.location ?? '', capacity: c.capacity ? String(c.capacity) : '', employment: c.employment ?? '', department: c.department ?? '', illustrative: c.illustrative, consentRef: c.consentRef ?? '' });
  }, [q.data]);
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((o) => ({ ...o, [k]: v }));
  const body = () => ({ ...f, category: f.category || null, image: f.image || null, employment: f.employment || null, capacity: f.capacity ? Number(f.capacity) : null, startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : null, endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : null });
  const save = useMutation({
    mutationFn: () => api<{ id: string }>(isNew ? '/admin/content' : `/admin/content/${id}`, { method: isNew ? 'POST' : 'PATCH', body: body() }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['admin', 'content'] }); if (isNew) router.replace(`/admin/content/${r.id}`); },
  });
  const status = useMutation({ mutationFn: (s: string) => api(`/admin/content/${id}/status`, { body: { status: s } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'content'] }) });
  const submit = () => {
    const r = contentSchema.safeParse(body());
    if (!r.success) { setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0] ?? 'form'), i.message]))); return; }
    setErrors({}); save.mutate();
  };
  if (!isNew && q.isLoading) return <LoadingBlock rows={8} />;
  if (!isNew && q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  const k = f.kind;
  return (
    <div className="space-y-6">
      <Link href="/admin/content" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy"><ArrowLeft className="h-4 w-4" aria-hidden />All content</Link>
      <PageHeader eyebrow={CONTENT_KIND_LABEL[k]} title={isNew ? 'New item' : f.title || 'Untitled'}
        actions={c && <div className="flex flex-wrap items-center gap-2"><StateBadge state={c.status} />
          {c.status !== 'PUBLISHED' && <Button variant="accent" size="sm" loading={status.isPending} onClick={() => status.mutate('PUBLISHED')}>Publish</Button>}
          {c.status === 'PUBLISHED' && <><Link href={`${CONTENT_PATH[c.kind]}/${c.slug}`} className="text-sm text-navy underline">View on site</Link><Button variant="secondary" size="sm" loading={status.isPending} onClick={() => status.mutate('DRAFT')}>Unpublish</Button></>}
          {c.status !== 'ARCHIVED' && <Button variant="ghost" size="sm" onClick={() => status.mutate('ARCHIVED')}>Archive</Button>}
        </div>} />
      {status.error && <Notice tone="danger">{(status.error as Error).message}</Notice>}
      <Card>
        <CardHeader title="Details" description={c?.status === 'PUBLISHED' ? 'Changes go live as soon as you save. The page address stays the same.' : 'Saved as a draft until you publish.'} />
        <CardBody>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Type" htmlFor="c-kind"><Select id="c-kind" value={k} disabled={!isNew} onChange={(e) => set('kind', e.target.value as ContentKind)}>{CONTENT_KINDS.map((x) => <option key={x} value={x}>{CONTENT_KIND_LABEL[x]}</option>)}</Select></Field>
              <Field label="Photo" htmlFor="c-img"><Select id="c-img" value={f.image} onChange={(e) => set('image', e.target.value)}><option value="">Default</option>{CONTENT_IMAGES.map((x) => <option key={x} value={x}>{humanize(x.replace(/([A-Z])/g, ' $1'))}</option>)}</Select></Field>
            </div>
            <Field label="Title" htmlFor="c-title" required error={errors.title}><Input id="c-title" value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={140} /></Field>
            <Field label="Summary" htmlFor="c-sum" required error={errors.summary} hint="One or two sentences shown on cards."><Textarea id="c-sum" rows={2} value={f.summary} onChange={(e) => set('summary', e.target.value)} maxLength={300} /></Field>
            <Field label="Body" htmlFor="c-body" required error={errors.body} hint="Plain text. Leave a blank line between paragraphs."><Textarea id="c-body" rows={10} value={f.body} onChange={(e) => set('body', e.target.value)} maxLength={20000} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {k === 'ARTICLE' && <Field label="Category" htmlFor="c-cat" required error={errors.category}><Select id="c-cat" value={f.category} onChange={(e) => set('category', e.target.value)}><option value="">Choose</option>{ARTICLE_CATEGORIES.map((x) => <option key={x} value={x}>{humanize(x)}</option>)}</Select></Field>}
              <Field label="City" htmlFor="c-city" hint="Optional"><Input id="c-city" value={f.city} onChange={(e) => set('city', e.target.value)} maxLength={60} /></Field>
              {k === 'EVENT' && (<>
                <Field label="Starts" htmlFor="c-start" required error={errors.startsAt}><Input id="c-start" type="datetime-local" value={f.startsAt} onChange={(e) => set('startsAt', e.target.value)} /></Field>
                <Field label="Ends" htmlFor="c-end" error={errors.endsAt}><Input id="c-end" type="datetime-local" value={f.endsAt} onChange={(e) => set('endsAt', e.target.value)} /></Field>
                <Field label="Venue" htmlFor="c-loc" required error={errors.location}><Input id="c-loc" value={f.location} onChange={(e) => set('location', e.target.value)} maxLength={200} /></Field>
                <Field label="Capacity" htmlFor="c-cap" required error={errors.capacity}><Input id="c-cap" type="number" min={1} max={5000} value={f.capacity} onChange={(e) => set('capacity', e.target.value)} /></Field>
              </>)}
              {k === 'JOB' && (<>
                <Field label="Type of role" htmlFor="c-emp" required error={errors.employment}><Select id="c-emp" value={f.employment} onChange={(e) => set('employment', e.target.value)}><option value="">Choose</option>{EMPLOYMENT_TYPES.map((x) => <option key={x} value={x}>{humanize(x)}</option>)}</Select></Field>
                <Field label="Team" htmlFor="c-dep"><Input id="c-dep" value={f.department} onChange={(e) => set('department', e.target.value)} maxLength={60} /></Field>
              </>)}
            </div>
            {k === 'STORY' && (
              <div className="space-y-3 rounded-2xl bg-soft p-4">
                <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={f.illustrative} onChange={(e) => set('illustrative', e.target.checked)} />This is an illustrative story, not a real person’s account (labelled on the site)</label>
                {!f.illustrative && <Field label="Consent reference" htmlFor="c-consent" required error={errors.consentRef} hint="The written consent of the people in the story, e.g. a form number."><Input id="c-consent" value={f.consentRef} onChange={(e) => set('consentRef', e.target.value)} maxLength={120} /></Field>}
              </div>
            )}
            {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
            {save.isSuccess && !isNew && <Notice tone="success">Saved.</Notice>}
            <Button type="submit" variant="accent" loading={save.isPending}>{isNew ? 'Save draft' : 'Save changes'}</Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}

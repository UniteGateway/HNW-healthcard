'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock, PageHeader, Select, Table, Tabs, Td } from '@hnw/ui';
import { CONTENT_KIND_LABEL, CONTENT_KINDS, type ContentKind } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { LinkButton } from '@/components/link-button';
import { StateBadge } from '@/components/admin-ui';
import { CONTENT_PATH } from '@/components/site-ui';

interface Row { id: string; kind: ContentKind; slug: string; title: string; status: string; startsAt: string | null; capacity: number | null; publishedAt: string | null; updatedAt: string; isDemo: boolean; illustrative: boolean; _count: { enquiries: number } }

export default function AdminContent() {
  const [kind, setKind] = useState<'' | ContentKind>('');
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['admin', 'content', kind, status], queryFn: () => api<Row[]>(`/admin/content${qs({ kind, status })}`) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration · website" title="Website content" description="News, success stories, health camps and job openings. Drafts are visible only here." actions={<LinkButton href="/admin/content/new" variant="accent"><Plus className="h-4 w-4" aria-hidden /> New item</LinkButton>} />
      <div className="flex flex-wrap items-center gap-3">
        <Tabs<'' | ContentKind> value={kind} onChange={setKind} items={[{ value: '', label: 'All' }, ...CONTENT_KINDS.map((k) => ({ value: k, label: CONTENT_KIND_LABEL[k] }))]} />
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-40"><option value="">Any status</option><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></Select>
      </div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="Nothing here yet" description="Create the first item with New item." /> : (
        <Table head={['Title', 'Type', 'Status', 'When', 'Sign-ups', 'Updated']}>
          {q.data!.map((r) => (
            <tr key={r.id} className="hover:bg-slate-50">
              <Td><Link href={`/admin/content/${r.id}`} className="font-medium text-navy hover:underline">{r.title}</Link>{r.status === 'PUBLISHED' && <div><Link href={`${CONTENT_PATH[r.kind]}/${r.slug}`} className="text-xs text-slate-500 hover:underline">{CONTENT_PATH[r.kind]}/{r.slug}</Link></div>}<div className="mt-1 flex gap-1">{r.illustrative && <Badge tone="info">Illustrative</Badge>}{r.isDemo && <Badge tone="neutral">Sample</Badge>}</div></Td>
              <Td>{CONTENT_KIND_LABEL[r.kind]}</Td>
              <Td><StateBadge state={r.status} /></Td>
              <Td className="whitespace-nowrap text-xs">{r.kind === 'EVENT' && r.startsAt ? fmtDateTime(r.startsAt) : r.publishedAt ? fmtDate(r.publishedAt) : '—'}</Td>
              <Td className="tabular-nums">{r.kind === 'EVENT' ? `${r._count.enquiries} / ${r.capacity ?? '—'}` : r.kind === 'JOB' ? `${r._count.enquiries} applications` : '—'}</Td>
              <Td className="whitespace-nowrap text-xs">{fmtDate(r.updatedAt)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

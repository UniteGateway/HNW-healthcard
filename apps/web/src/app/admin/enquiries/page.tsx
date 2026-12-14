'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Select, Stat, Table, Tabs, Td } from '@hnw/ui';
import { CONTACT_TOPIC_LABEL, ENQUIRY_KIND_LABEL, ENQUIRY_KINDS, type EnquiryKind } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { StateBadge } from '@/components/admin-ui';

interface Res { rows: Array<{ id: string; code: string; kind: EnquiryKind; topic: string | null; city: string | null; organisation: string | null; status: string; name: string; content: { title: string } | null; createdAt: string; isDemo: boolean }>; counts: Array<{ kind: EnquiryKind; status: string; count: number }>; retentionDays: number }

export default function AdminEnquiries() {
  const [kind, setKind] = useState<'' | EnquiryKind>('');
  const [status, setStatus] = useState('NEW');
  const q = useQuery({ queryKey: ['admin', 'enquiries', kind, status], queryFn: () => api<Res>(`/admin/enquiries${qs({ kind, status })}`) });
  const open = (k?: EnquiryKind) => (q.data?.counts ?? []).filter((c) => c.status !== 'CLOSED' && (!k || c.kind === k)).reduce((t, c) => t + c.count, 0);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration · website" title="Website enquiries" description="Messages, quote requests, event registrations and job applications from the public website." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Open enquiries" value={open()} tone={open() ? 'alert' : 'default'} />
        <Stat label="Corporate quotes open" value={open('CORPORATE')} accent="gold" />
        <Stat label="Event registrations open" value={open('EVENT')} accent="green" />
        <Stat label="Job applications open" value={open('CAREERS')} accent="navy" />
      </div>
      {q.data && <Notice tone="info">Contact details are encrypted and shown only when you open an enquiry (each view is logged). Enquiries are deleted after {q.data.retentionDays} days.</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <div className="overflow-x-auto"><Tabs<'' | EnquiryKind> value={kind} onChange={setKind} items={[{ value: '', label: 'All' }, ...ENQUIRY_KINDS.map((k) => ({ value: k, label: ENQUIRY_KIND_LABEL[k] }))]} /></div>
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-40"><option value="">Any status</option><option value="NEW">New</option><option value="IN_PROGRESS">In progress</option><option value="CLOSED">Closed</option></Select>
      </div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.rows.length ? <EmptyState title="No enquiries" description="Nothing matches these filters." /> : (
        <Table head={['Reference', 'Type', 'From', 'About', 'Received', 'Status']}>
          {q.data!.rows.map((r) => (
            <tr key={r.id} className="hover:bg-slate-50">
              <Td><Link href={`/admin/enquiries/${r.id}`} className="font-mono text-xs font-medium text-navy hover:underline">{r.code}</Link>{r.isDemo && <div><Badge tone="neutral">Sample</Badge></div>}</Td>
              <Td>{ENQUIRY_KIND_LABEL[r.kind]}</Td>
              <Td>{r.name}{r.city && <div className="text-xs text-slate-500">{r.city}</div>}</Td>
              <Td className="text-sm">{r.content?.title ?? r.organisation ?? (r.topic ? CONTACT_TOPIC_LABEL[r.topic as keyof typeof CONTACT_TOPIC_LABEL] : '—')}</Td>
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(r.createdAt)}</Td>
              <Td><StateBadge state={r.status} /></Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, ErrorState, Input, LoadingBlock, Notice, PageHeader, Select, Table, Td } from '@hnw/ui';
import { TIER_LABELS, type MembershipTier } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtDateTime, formatINR, humanize } from '@/lib/format';
import { StateBadge } from '@/components/admin-ui';

interface Row { id: string; code: string; kind: string; plan: string; tier: MembershipTier; member: { id: string; name: string }; basePaise: number; creditPaise: number; gstPaise: number; totalPaise: number; status: string; gateway: string | null; gatewayRef: string | null; failureReason: string | null; paidAt: string | null; createdAt: string }

export default function AdminOrders() {
  const [text, setText] = useState('');
  const [f, setF] = useState({ status: '', q: '' });
  const q = useQuery({ queryKey: ['admin', 'orders', f], queryFn: () => api<Row[]>(`/admin/orders${qs(f)}`) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration" title="Orders" description="Membership purchases, renewals and upgrades." />
      <Notice tone="info">HNWmart and pharmacy orders will appear here once those modules are built.</Notice>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setF((o) => ({ ...o, q: text.trim() })); }}>
        <Input aria-label="Search by order code" placeholder="Order code" value={text} onChange={(e) => setText(e.target.value)} className="min-w-[200px] flex-1" />
        <Select aria-label="Status" value={f.status} onChange={(e) => setF((o) => ({ ...o, status: e.target.value }))}><option value="">Any status</option><option value="SUCCEEDED">Paid</option><option value="FAILED">Failed</option><option value="CREATED">Not paid yet</option></Select>
        <Button type="submit">Search</Button>
      </form>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No orders match" description="Clear the filters to see all orders." /> : (
        <Table head={['Order', 'Member', 'Plan', 'Price', 'GST', 'Total', 'Status', 'Date']}>
          {q.data!.map((o) => (
            <tr key={o.id}>
              <Td className="font-mono text-xs">{o.code}<div className="font-sans text-slate-500">{humanize(o.kind)}</div></Td>
              <Td><Link href={`/admin/members/${o.member.id}`} className="text-navy hover:underline">{o.member.name}</Link></Td>
              <Td>{o.plan} <Badge tone="gold">{TIER_LABELS[o.tier]}</Badge></Td>
              <Td className="tabular-nums">{formatINR(o.basePaise)}{o.creditPaise > 0 && <div className="text-xs text-slate-500">− {formatINR(o.creditPaise)} credit</div>}</Td>
              <Td className="tabular-nums">{formatINR(o.gstPaise)}</Td>
              <Td className="tabular-nums font-semibold text-navy">{formatINR(o.totalPaise)}</Td>
              <Td><StateBadge state={o.status} />{o.failureReason && <div className="mt-1 text-xs text-red-600">{o.failureReason}</div>}</Td>
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(o.paidAt ?? o.createdAt)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

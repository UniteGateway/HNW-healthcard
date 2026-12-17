'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Stat, Table, Tabs, Td } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { fmtDateTime, formatINR } from '@/lib/format';
import { StateBadge } from '@/components/admin-ui';

type Stream = '' | 'MEMBERSHIP' | 'TELE' | 'LAB' | 'MARKETPLACE';
interface Row { stream: Exclude<Stream, ''>; ref: string; member: { id: string; name: string }; amountPaise: number; direction: 'IN' | 'OUT'; status: string; at: string; gateway: string | null; gatewayRef: string | null }
interface Res { rows: Row[]; totals: Record<string, { inPaise: number; outPaise: number; failed: number }>; testMode: boolean }
const LABEL: Record<Exclude<Stream, ''>, string> = { MEMBERSHIP: 'Memberships', TELE: 'Teleconsultations', LAB: 'Lab tests', MARKETPLACE: 'Infrastructure marketplace' };

export default function AdminPayments() {
  const [stream, setStream] = useState<Stream>('');
  const q = useQuery({ queryKey: ['admin', 'payments', stream], queryFn: () => api<Res>(`/admin/payments${qs({ stream })}`) });
  const t = Object.values(q.data?.totals ?? {}).reduce((a, x) => ({ inPaise: a.inPaise + x.inPaise, outPaise: a.outPaise + x.outPaise, failed: a.failed + x.failed }), { inPaise: 0, outPaise: 0, failed: 0 });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration" title="Payments & refunds" description="Every payment and refund across HNW services in the last 12 months." />
      {q.data?.testMode && <Notice tone="warning">Payments are in test mode. No real money has moved; references come from the test gateway.</Notice>}
      <Tabs<Stream> value={stream} onChange={setStream} items={[{ value: '', label: 'All' }, ...(Object.keys(LABEL) as Array<Exclude<Stream, ''>>).map((k) => ({ value: k, label: LABEL[k] }))]} />
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Collected" value={formatINR(t.inPaise)} icon={<ArrowDownLeft />} accent="green" />
            <Stat label="Refunded" value={formatINR(t.outPaise)} icon={<ArrowUpRight />} accent="gold" />
            <Stat label="Failed payments" value={t.failed} tone={t.failed ? 'alert' : 'default'} />
          </div>
          {!q.data!.rows.length ? <EmptyState title="No payments yet" description="Payments appear here as members pay." /> : (
            <Table head={['Reference', 'Service', 'Member', 'Amount', 'Status', 'Gateway reference', 'Date']}>
              {q.data!.rows.map((r, i) => (
                <tr key={i}>
                  <Td className="font-mono text-xs">{r.ref}</Td>
                  <Td>{LABEL[r.stream]}</Td>
                  <Td><Link href={`/admin/members/${r.member.id}`} className="text-navy hover:underline">{r.member.name}</Link></Td>
                  <Td className={`tabular-nums font-semibold ${r.direction === 'OUT' ? 'text-orange-700' : 'text-navy'}`}>{r.direction === 'OUT' ? '− ' : ''}{formatINR(r.amountPaise)}</Td>
                  <Td><StateBadge state={r.status} /></Td>
                  <Td className="font-mono text-xs text-slate-500">{r.gatewayRef ?? '—'}{r.gateway && <div><Badge tone="neutral">{r.gateway}</Badge></div>}</Td>
                  <Td className="whitespace-nowrap text-xs">{fmtDateTime(r.at)}</Td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
    </div>
  );
}

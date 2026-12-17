'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Input, LoadingBlock, Notice, PageHeader, Select, Stat, Table, Td } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { fmtDateTime, formatINR, humanize } from '@/lib/format';
import { StateBadge } from '@/components/admin-ui';

interface Row { kind: 'OPD' | 'TELE' | 'LAB'; id: string; code: string; provider: string; detail: string; status: string; at: string; amountPaise: number; benefit: boolean; member: { id: string; name: string }; isDemo: boolean }
interface Res { rows: Row[]; counts: Record<string, Record<string, number>>; note: string }
const KIND: Record<Row['kind'], string> = { OPD: 'OPD visit', TELE: 'Teleconsultation', LAB: 'Lab booking' };

export default function AdminAppointments() {
  const [text, setText] = useState('');
  const [f, setF] = useState({ kind: '', q: '' });
  const q = useQuery({ queryKey: ['admin', 'activity', f], queryFn: () => api<Res>(`/admin/activity${qs(f)}`) });
  const total = (k: string) => Object.values(q.data?.counts[k] ?? {}).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration" title="Appointments" description="OPD visits, teleconsultations and lab bookings from 30 days ago to 60 days ahead." />
      {q.data && <Notice tone="info"><span className="inline-flex items-center gap-1.5"><Lock className="h-4 w-4" aria-hidden />{q.data.note}</span></Notice>}
      {q.data && <div className="grid gap-4 sm:grid-cols-3"><Stat label="OPD visits" value={total('OPD')} accent="navy" /><Stat label="Teleconsultations" value={total('TELE')} accent="orange" /><Stat label="Lab bookings" value={total('LAB')} accent="green" /></div>}
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setF((o) => ({ ...o, q: text.trim() })); }}>
        <Input aria-label="Search by booking code" placeholder="Booking code" value={text} onChange={(e) => setText(e.target.value)} className="min-w-[200px] flex-1" />
        <Select aria-label="Type" value={f.kind} onChange={(e) => setF((o) => ({ ...o, kind: e.target.value }))}><option value="">All types</option><option value="OPD">OPD visits</option><option value="TELE">Teleconsultations</option><option value="LAB">Lab bookings</option></Select>
        <Button type="submit">Search</Button>
      </form>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.rows.length ? <EmptyState title="Nothing in this period" description="Try another type or clear the search." /> : (
        <Table head={['Code', 'Type', 'Provider', 'Member', 'When', 'Fee', 'Status']}>
          {q.data!.rows.map((r) => (
            <tr key={r.kind + r.id}>
              <Td className="font-mono text-xs">{r.code}{r.isDemo && <div><Badge tone="neutral">Sample</Badge></div>}</Td>
              <Td>{KIND[r.kind]}<div className="text-xs text-slate-500">{humanize(r.detail)}</div></Td>
              <Td>{r.provider}</Td>
              <Td><Link href={`/admin/members/${r.member.id}`} className="text-navy hover:underline">{r.member.name}</Link></Td>
              <Td className="whitespace-nowrap">{fmtDateTime(r.at)}</Td>
              <Td className="tabular-nums">{r.benefit ? <Badge tone="gold">Membership benefit</Badge> : r.amountPaise ? formatINR(r.amountPaise) : '—'}</Td>
              <Td><StateBadge state={r.status} /></Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

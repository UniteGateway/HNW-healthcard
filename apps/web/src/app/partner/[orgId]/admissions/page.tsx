'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, ClipboardList, DoorOpen, HeartPulse } from 'lucide-react';
import { Badge, Card, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader, Select, Stat, Table, Td } from '@hnw/ui';
import { ADMISSION_STATUSES, ADMISSION_STATUS_LABELS, PAYMENT_MODE_LABELS, type PaymentMode } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtDate, fmtDateTime, formatINR } from '@/lib/format';
import type { StayListRow } from '@/lib/stays';
import { StayBadge } from '@/components/stay-ui';
import { useOrg } from '../org-context';

interface Desk {
  counts: Record<string, number>;
  admissions: StayListRow[];
  bedRequests: Array<{ id: string; code: string; status: string; urgency: string; requesterType: string; startsAt: string; bedVerifiedAt: string | null; resource: { title: string } }>;
}

export default function AdmissionsDesk() {
  const { org } = useOrg();
  const [status, setStatus] = useState('OPEN');
  const q = useQuery({ queryKey: ['admissions', org.id, status], queryFn: () => api<Desk>(`/orgs/${org.id}/admissions${qs({ status })}`), refetchInterval: 30_000 });
  const c = q.data?.counts ?? {};
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hospital" title="Admissions desk" description="Planned stays from HNW members: reply to requests, run the admission checklist, record pre-authorisation, the bill and the discharge summary." />
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="New requests" value={c.REQUESTED ?? 0} icon={<ClipboardList className="h-5 w-5" />} />
        <Stat label="Planned" value={c.PRE_ADMISSION ?? 0} icon={<BedDouble className="h-5 w-5" />} />
        <Stat label="In hospital" value={c.ADMITTED ?? 0} icon={<HeartPulse className="h-5 w-5" />} />
        <Stat label="Discharged, bill open" value={c.DISCHARGED ?? 0} icon={<DoorOpen className="h-5 w-5" />} />
      </div>
      {q.data && q.data.bedRequests.length > 0 && (
        <Card>
          <CardHeader title="Bed booking requests waiting on you" description="Verify a bed is really free before approving, and again before confirming admission." />
          <Table head={['Booking', 'Bed', 'From', 'Stage', '']}>
            {q.data.bedRequests.map((b) => (
              <tr key={b.id}>
                <Td className="font-medium text-navy">{b.code}{b.urgency === 'EMERGENCY' && <Badge tone="danger" className="ml-2">Emergency</Badge>}</Td>
                <Td>{b.resource.title}</Td>
                <Td>{fmtDateTime(b.startsAt)}</Td>
                <Td>{b.status.replaceAll('_', ' ').toLowerCase()}{b.bedVerifiedAt ? ' · bed verified' : ''}</Td>
                <Td><Link className="text-sm text-orange-600 underline" href={`/partner/${org.id}/bookings/${b.id}`}>Open</Link></Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      <Card>
        <CardHeader title="Stays" action={<Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-48"><option value="OPEN">All open</option>{ADMISSION_STATUSES.map((s) => <option key={s} value={s}>{ADMISSION_STATUS_LABELS[s]}</option>)}</Select>} />
        {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.admissions.length ? (
          <EmptyState icon={<BedDouble className="h-8 w-8" />} title="No stays here" description="Admission requests from members and confirmed bed bookings appear here." />
        ) : (
          <Table head={['Stay', 'Patient', 'Planned', 'Payment', 'Status', 'Bill']}>
            {q.data.admissions.map((a) => (
              <tr key={a.id}>
                <Td><Link className="font-medium text-orange-600 underline" href={`/partner/${org.id}/admissions/${a.id}`}>{a.code}</Link><p className="text-xs text-slate-500">{a.source === 'BED_BOOKING' ? 'Bed booking' : 'Admission help'}</p></Td>
                <Td>{a.patientName ?? '—'}{a.patientAge != null ? `, ${a.patientAge}` : ''}</Td>
                <Td>{fmtDate(a.plannedFor)}{a.ward ? <p className="text-xs text-slate-500">{a.ward}</p> : null}</Td>
                <Td>{PAYMENT_MODE_LABELS[a.paymentMode as PaymentMode] ?? a.paymentMode}</Td>
                <Td><StayBadge status={a.status} label={a.statusLabel} /></Td>
                <Td>{a.billTotalPaise ? formatINR(a.billTotalPaise) : '—'}{a.finalised ? <p className="text-xs text-slate-500">final</p> : null}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}

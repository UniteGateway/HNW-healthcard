'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { History, Star } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { KIND_LABEL, MODE_LABEL, type ConsultKind, type ConsultMode, type ConsultStatus } from '@/lib/tele';
import { ConsultBadge, patientLine } from '@/components/tele-ui';

interface H { id: string; code: string; kind: ConsultKind; mode: ConsultMode; status: ConsultStatus; queuedAt: string; completedAt: string | null; patient: { name: string; age: number; sex: string }; prescription: string | null; rating: number | null }

export default function DoctorHistory() {
  const q = useQuery({ queryKey: ['tele', 'history'], queryFn: () => api<H[]>('/tele/doctor/history') });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Doctor console" title="Past consultations" description="Your last 50 consultations. Opening one is recorded in the audit log." />
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : q.data!.length === 0 ? <EmptyState icon={<History className="h-8 w-8" />} title="No past consultations" /> : (
        <Card className="overflow-hidden">
          <Table head={['When', 'Patient', 'Type', 'Prescription', 'Rating', 'Status']}>
            {q.data!.map((h) => (
              <tr key={h.id} className="hover:bg-navy-50/40">
                <Td><Link className="font-medium text-navy hover:underline" href={`/portal/doctor/consultations/${h.id}`}>{fmtDateTime(h.completedAt ?? h.queuedAt)}</Link><div className="font-mono text-xs text-slate-400">{h.code}</div></Td>
                <Td>{patientLine(h.patient)}</Td>
                <Td>{KIND_LABEL[h.kind]} · {MODE_LABEL[h.mode]}</Td>
                <Td>{h.prescription ?? '—'}</Td>
                <Td>{h.rating ? <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-gold text-gold" />{h.rating}</span> : '—'}</Td>
                <Td><ConsultBadge status={h.status} /></Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </div>
  );
}

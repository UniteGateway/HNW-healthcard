'use client';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { VOUCHER_STATUS_LABELS, type VoucherStatus } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { download, toCsv } from '@/lib/corporate';
import { useCorp, VoucherBadge } from '@/components/corporate-ui';

interface Report {
  rows: Array<{ employeeCode: string; name: string; department: string | null; employment: 'ACTIVE' | 'LEFT'; voucher: string | null; plan: string | null; cardStatus: VoucherStatus | 'NOT_ASSIGNED'; activatedAt: string | null; validUntil: string | null }>;
  departments: Array<{ department: string; employees: number; activated: number }>;
}

export default function HrReports() {
  const { org } = useCorp();
  const q = useQuery({ queryKey: ['corp', org.id, 'hr'], queryFn: () => api<Report>(`/corporate/${org.id}/hr-report`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data!;
  const exportCsv = () => download(`hnw-enrolment-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(r.rows.map((x) => ({
    'Employee ID': x.employeeCode, Name: x.name, Department: x.department ?? '', Employment: x.employment === 'ACTIVE' ? 'Current' : 'Left', Plan: x.plan ?? '',
    'Card status': x.cardStatus === 'NOT_ASSIGNED' ? 'No card' : VOUCHER_STATUS_LABELS[x.cardStatus], 'Activated on': x.activatedAt?.slice(0, 10) ?? '', 'Valid until': x.validUntil?.slice(0, 10) ?? '', Reference: x.voucher ?? '',
  }))));
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HR reports" title="Enrolment report" description="Who has a card and whether they activated it. Health information is never included." actions={<Button variant="secondary" onClick={exportCsv} disabled={!r.rows.length}><Download className="h-4 w-4" /> Download CSV</Button>} />
      <Card>
        <CardHeader title="Activation by department" description="Current employees only" />
        <CardBody>{!r.departments.length ? <p className="text-sm text-slate-500">No employees yet.</p> : (
          <ul className="space-y-3 text-sm">{r.departments.map((d) => (
            <li key={d.department} className="grid grid-cols-[minmax(0,140px)_1fr_80px] items-center gap-3">
              <span className="truncate">{d.department}</span>
              <span className="h-2.5 rounded-full bg-slate-100"><span className="block h-2.5 rounded-full bg-emerald-500" style={{ width: `${(d.activated / d.employees) * 100}%` }} /></span>
              <span className="text-right text-slate-600">{d.activated}/{d.employees}</span>
            </li>
          ))}</ul>
        )}</CardBody>
      </Card>
      <Card>
        <CardHeader title="Roster and card status" />
        <CardBody>{!r.rows.length ? <EmptyState icon={<FileSpreadsheet className="h-8 w-8" />} title="No employees yet" /> : (
          <Table head={['Employee', 'Department', 'Card', 'Activated', 'Valid until']}>
            {r.rows.map((x) => (
              <tr key={x.employeeCode}>
                <Td><p className="font-medium text-navy">{x.name}</p><p className="text-xs text-slate-500">{x.employeeCode}{x.employment === 'LEFT' ? ' · left' : ''}</p></Td>
                <Td>{x.department ?? '—'}</Td>
                <Td>{x.cardStatus === 'NOT_ASSIGNED' ? <Badge tone="neutral">No card</Badge> : <><VoucherBadge status={x.cardStatus} /><p className="text-xs text-slate-500">{x.plan}</p></>}</Td>
                <Td>{fmtDate(x.activatedAt) || '—'}</Td>
                <Td>{fmtDate(x.validUntil) || '—'}</Td>
              </tr>
            ))}
          </Table>
        )}</CardBody>
      </Card>
    </div>
  );
}

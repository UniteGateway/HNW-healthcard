'use client';
import { useQuery } from '@tanstack/react-query';
import { Download, Lock } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { CountChart } from '@/components/charts';
import { useOrg } from '../../org-context';
import { PharmacyTabs } from '../shared';

type Rep = {
  months: Array<{ month: string; orders: number; grossPaise: number; discountPaise: number; salesPaise: number; refundedPaise: number }>;
  topMedicines: Array<{ name: string; qty: number; salesPaise: number }>;
  status: { delivered: number; cancelled: number; rejected: number; active: number };
  rx: { approved: number; rejected: number };
  h1Register: Array<{ date: string | null; code: string; patient: string; prescriber: string; medicine: string; qty: number; batches: string }>;
};
const label = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' });

function csv(rows: Rep['h1Register']) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const body = [['Date', 'Order', 'Patient', 'Prescriber', 'Medicine', 'Qty', 'Batches'], ...rows.map((r) => [r.date ? fmtDate(r.date) : '', r.code, r.patient, r.prescriber, r.medicine, r.qty, r.batches])].map((r) => r.map(esc).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv' }));
  const a = document.createElement('a'); a.href = url; a.download = 'schedule-h1-register.csv'; a.click(); URL.revokeObjectURL(url);
}

export default function Reports() {
  const { org, canAdmin } = useOrg();
  const q = useQuery({ queryKey: ['pharmacy-ws', org.id, 'reports'], queryFn: () => api<Rep>(`/orgs/${org.id}/pharmacy/reports`), enabled: canAdmin });
  if (!canAdmin) return <div className="space-y-5"><PageHeader eyebrow="Pharmacy" title="Reports" /><PharmacyTabs orgId={org.id} /><Notice tone="info">Reports are for the pharmacy’s owners and admins.</Notice></div>;
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  const total = d.months.reduce((s, m) => s + m.salesPaise, 0);
  const chart = d.months.map((m) => ({ month: label(m.month), sales: Math.round(m.salesPaise / 100), orders: m.orders }));
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pharmacy" title="Reports" description="Delivered orders over the last 6 months, top medicines and the Schedule H1 register." />
      <PharmacyTabs orgId={org.id} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Sales, 6 months" value={formatINR(total)} accent="gold" />
        <Stat label="Delivered orders" value={d.status.delivered} />
        <Stat label="Cancelled / declined" value={d.status.cancelled + d.status.rejected} />
        <Stat label="Prescriptions approved / declined" value={`${d.rx.approved} / ${d.rx.rejected}`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card><CardHeader title="Delivered orders per month" /><CardBody><CountChart data={chart} dataKey="orders" label="Delivered orders per month" /></CardBody></Card>
        <Card><CardHeader title="Sales per month (₹)" /><CardBody><CountChart data={chart} dataKey="sales" label="Sales in rupees per month" /></CardBody></Card>
      </div>
      <Card>
        <CardHeader title="Top medicines" />
        <CardBody className="p-0">{!d.topMedicines.length ? <div className="p-6"><EmptyState title="No sales yet" /></div> : (
          <Table head={['Medicine', 'Packs sold', 'Sales']}>{d.topMedicines.map((t) => <tr key={t.name}><Td>{t.name}</Td><Td>{t.qty}</Td><Td>{formatINR(t.salesPaise)}</Td></tr>)}</Table>
        )}</CardBody>
      </Card>
      <Card>
        <CardHeader title="Schedule H1 register" description="Required by the Drugs and Cosmetics Rules. Keep for 3 years. Opening it is logged." action={d.h1Register.length > 0 && <Button size="sm" variant="secondary" onClick={() => csv(d.h1Register)}><Download className="h-4 w-4" /> CSV</Button>} />
        <CardBody className="p-0">{!d.h1Register.length ? <div className="p-6"><EmptyState icon={<Lock className="h-8 w-8" />} title="No Schedule H1 sales in this period" /></div> : (
          <Table head={['Date', 'Order', 'Patient', 'Prescriber', 'Medicine', 'Qty', 'Batch']}>{d.h1Register.map((r, i) => <tr key={i}><Td className="whitespace-nowrap">{r.date ? fmtDate(r.date) : '—'}</Td><Td>{r.code}</Td><Td>{r.patient}</Td><Td>{r.prescriber}</Td><Td>{r.medicine}</Td><Td>{r.qty}</Td><Td className="font-mono text-xs">{r.batches}</Td></tr>)}</Table>
        )}</CardBody>
      </Card>
    </div>
  );
}

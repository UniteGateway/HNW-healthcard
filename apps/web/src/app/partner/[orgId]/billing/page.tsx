'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Download, IndianRupee, Landmark, Receipt, Wallet } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR, humanize } from '@/lib/format';
import { StackedMonthlyChart } from '@/components/charts';
import { useOrg } from '../org-context';

interface Row { collected: number; refunded: number; settledGross: number; earned: number; commission: number; paidOut: number }
interface Billing {
  months: Array<Row & { month: string; opd: { visits: number; paidAtDesk: number; benefitVisits: number } }>;
  byService: Record<'marketplace' | 'labs' | 'telemedicine' | 'pharmacy', Row>;
  balances: { heldForServicePaise: number; payablePaise: number };
  recent: Array<{ id: string; at: string; kind: string; memo: string; service: string; amountPaise: number }>;
}
const monthLabel = (k: string) => new Date(`${k}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const SERVICE_LABEL: Record<string, string> = { marketplace: 'Infrastructure marketplace', labs: 'Diagnostics', telemedicine: 'Telemedicine', pharmacy: 'Pharmacy orders', hnwmart: 'HNWmart orders', other: 'Other' };
const KIND_LABEL: Record<string, string> = { COLLECTION: 'Payment received', LAB_FEE_COLLECTED: 'Lab fee received', TELE_FEE_COLLECTED: 'Consultation fee received', REFUND: 'Refund to customer', TELE_FEE_REFUNDED: 'Consultation refund', SETTLEMENT: 'Settled to you', LAB_SETTLED: 'Lab fee settled', TELE_SETTLED: 'Consultation settled', PAYOUT: 'Paid to your bank' };

function csv(b: Billing) {
  const head = ['Month', 'Collected by HNW', 'Refunded', 'Your earnings', 'HNW fee incl. GST', 'Paid to you', 'OPD visits', 'OPD fees paid at desk', 'OPD benefit visits'];
  const rows = b.months.map((m) => [m.month, m.collected, m.refunded, m.earned, m.commission, m.paidOut, m.opd.visits, m.opd.paidAtDesk, m.opd.benefitVisits].map((v, i) => ((i >= 1 && i <= 5) || i === 7 ? (Number(v) / 100).toFixed(2) : v)));
  return [head, ...rows].map((r) => r.join(',')).join('\n');
}

export default function BillingPage() {
  const { org } = useOrg();
  const q = useQuery({ queryKey: ['billing', org.id], queryFn: () => api<Billing>(`/orgs/${org.id}/billing?months=6`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const b = q.data!;
  const t = b.months.reduce((s, m) => ({ earned: s.earned + m.earned, commission: s.commission + m.commission, paidOut: s.paidOut + m.paidOut, desk: s.desk + m.opd.paidAtDesk }), { earned: 0, commission: 0, paidOut: 0, desk: 0 });
  const download = () => {
    const url = URL.createObjectURL(new Blob([csv(b)], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `hnw-statement-${org.displayName.replace(/\W+/g, '-').toLowerCase()}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Finance" title="Billing statement" description="Six months of money HNW collected for you, its fee, and what was paid to your bank. OPD fees you collect at your own desk are listed separately." actions={<Button variant="secondary" onClick={download}><Download className="h-4 w-4" aria-hidden />Download CSV</Button>} />
      <Notice>Payments in this environment use the test gateway. No real money moves.</Notice>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Your earnings (6 months)" value={formatINR(t.earned)} icon={<IndianRupee className="h-4 w-4" />} />
        <Stat label="HNW fee incl. GST" value={formatINR(t.commission)} icon={<Receipt className="h-4 w-4" />} accent="orange" />
        <Stat label="Owed to you now" value={formatINR(b.balances.payablePaise)} hint="Earned but not yet paid out" icon={<Wallet className="h-4 w-4" />} />
        <Stat label="Held until the service is done" value={formatINR(b.balances.heldForServicePaise)} icon={<Landmark className="h-4 w-4" />} />
      </div>
      <Card>
        <CardHeader title="Settled each month" description="Your earnings and the HNW fee, at the time each service was settled." />
        <CardBody>
          <StackedMonthlyChart label="Monthly earnings and HNW fee" data={b.months.map((m) => ({ month: monthLabel(m.month), earned: m.earned, commission: m.commission }))} series={[{ key: 'earned', label: 'Your earnings' }, { key: 'commission', label: 'HNW fee incl. GST' }]} format={(v) => formatINR(v)} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Monthly statement" />
        <CardBody>
          <Table head={['Month', 'Collected by HNW', 'Refunded', 'Your earnings', 'HNW fee', 'Paid to you', 'OPD at your desk']}>
            {[...b.months].reverse().map((m) => (
              <tr key={m.month}>
                <Td className="font-medium">{monthLabel(m.month)}</Td>
                <Td className="tabular-nums">{formatINR(m.collected)}</Td>
                <Td className="tabular-nums">{formatINR(m.refunded)}</Td>
                <Td className="tabular-nums font-semibold">{formatINR(m.earned)}</Td>
                <Td className="tabular-nums">{formatINR(m.commission)}</Td>
                <Td className="tabular-nums">{formatINR(m.paidOut)}</Td>
                <Td className="text-xs">{m.opd.visits ? <>{m.opd.visits} visits · {formatINR(m.opd.paidAtDesk)}{m.opd.benefitVisits > 0 && <span className="block text-slate-500">{m.opd.benefitVisits} free under membership</span>}</> : '—'}</Td>
              </tr>
            ))}
          </Table>
          <p className="mt-3 text-xs text-slate-500">OPD fees are paid to you at the hospital and never pass through HNW, so no HNW fee applies. Free membership visits are covered by your partner agreement.</p>
        </CardBody>
      </Card>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr] [&>*]:min-w-0">
        <Card>
          <CardHeader title="By service" />
          <CardBody>
            <ul className="space-y-3 text-sm">
              {(Object.keys(b.byService) as Array<keyof Billing['byService']>).map((k) => (
                <li key={k} className="rounded-2xl bg-soft p-3"><p className="font-medium text-navy">{SERVICE_LABEL[k]}</p><p className="text-xs text-slate-600">Earned {formatINR(b.byService[k].earned)} · fee {formatINR(b.byService[k].commission)} · collected {formatINR(b.byService[k].collected)}</p></li>
              ))}
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent entries" description={<>Invoices for marketplace bookings are under <Link className="underline" href={`/partner/${org.id}/finance`}>Payments & settlements</Link>.</>} />
          <CardBody>
            {b.recent.length === 0 ? <p className="text-sm text-slate-500">Nothing recorded yet.</p> : (
              <Table head={['Date', 'Entry', 'Service', 'Amount']}>
                {b.recent.map((r) => <tr key={r.id}><Td className="whitespace-nowrap text-xs">{fmtDate(r.at)}</Td><Td><p className="text-sm">{KIND_LABEL[r.kind] ?? humanize(r.kind)}</p><p className="text-xs text-slate-500">{r.memo}</p></Td><Td className="text-xs">{SERVICE_LABEL[r.service]}</Td><Td className="tabular-nums">{formatINR(r.amountPaise)}</Td></tr>)}
              </Table>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR, humanize } from '@/lib/format';
import { StatusBadge } from '@/components/status';
import { useOrg } from '../org-context';

interface Fin {
  settlements: Array<{ id: string; status: string; grossPaise: number; commissionPaise: number; commissionGstPaise: number; netPaise: number; createdAt: string; paidAt: string | null; payoutRef: string | null; booking: { code: string; resource: { title: string } } }>;
  invoices: Array<{ id: string; number: string; kind: string; totalPaise: number; issuedAt: string; billedToName: string; issuerName: string; booking: { code: string; providerOrgId: string } }>;
  fundsHeldPaise: number; paidOutPaise: number; outstandingPayablePaise: number;
}

export default function Finance() {
  const { org } = useOrg();
  const q = useQuery({ queryKey: ['finance', org.id], queryFn: () => api<Fin>(`/orgs/${org.id}/finance`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const f = q.data!;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Finance" title="Payments & settlements" description={`Requester payments are held by HNW until completion, then settled to you minus the ${org.platformFeeBps / 100}% marketplace fee (+18% GST on the fee).`} />
      <Notice>Payments in this environment use the sandbox gateway — no real money moves. Settlement payouts are recorded against a payout reference.</Notice>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Held for your bookings" value={formatINR(f.fundsHeldPaise)} hint="Released at settlement" />
        <Stat label="Paid out to you" value={formatINR(f.paidOutPaise)} />
        <Stat label="You owe (as requester)" value={formatINR(f.outstandingPayablePaise)} hint="Completed bookings with balance due" />
      </div>
      <Card>
        <CardHeader title="Settlements" />
        <CardBody>
          {f.settlements.length === 0 ? <p className="text-sm text-slate-500">No settlements yet.</p> : (
            <Table head={['Booking', 'Gross', 'Fee', 'GST on fee', 'Net', 'Status']}>
              {f.settlements.map((s) => <tr key={s.id}><Td><span className="font-mono text-xs">{s.booking.code}</span><p className="text-xs text-slate-500">{s.booking.resource.title}</p></Td><Td>{formatINR(s.grossPaise)}</Td><Td>{formatINR(s.commissionPaise)}</Td><Td>{formatINR(s.commissionGstPaise)}</Td><Td className="font-semibold">{formatINR(s.netPaise)}</Td><Td><StatusBadge status={s.status} />{s.paidAt && <p className="text-xs text-slate-500">{fmtDate(s.paidAt)} · {s.payoutRef}</p>}</Td></tr>)}
            </Table>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Invoices, receipts & credit notes" />
        <CardBody>
          {f.invoices.length === 0 ? <p className="text-sm text-slate-500">No documents yet.</p> : (
            <Table head={['Number', 'Type', 'Booking', 'Issued by → to', 'Total', 'Date']}>
              {f.invoices.map((i) => <tr key={i.id}><Td><Link href={`/marketplace/invoices/${i.id}`} className="font-mono text-xs text-navy underline">{i.number}</Link></Td><Td className="text-xs">{humanize(i.kind)}</Td><Td className="font-mono text-xs">{i.booking.code}</Td><Td className="text-xs">{i.issuerName} → {i.billedToName}</Td><Td>{formatINR(i.totalPaise)}</Td><Td className="text-xs">{fmtDate(i.issuedAt)}</Td></tr>)}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

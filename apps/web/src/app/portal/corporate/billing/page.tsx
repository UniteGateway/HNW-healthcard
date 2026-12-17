'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Printer, Receipt } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useCorpOrders, type VoucherOrder } from '@/lib/corporate';
import { useCorp } from '@/components/corporate-ui';

interface Invoice {
  order: VoucherOrder; issuer: { name: string; gstin: string | null; state: string }; buyer: { legalName: string; gstin: string | null; address: string };
  tax: { cgstPaise: number; sgstPaise: number; igstPaise: number }; sacCode: string;
}

function InvoiceView({ orgId, id }: { orgId: string; id: string }) {
  const q = useQuery({ queryKey: ['corp', orgId, 'invoice', id], queryFn: () => api<Invoice>(`/corporate/${orgId}/orders/${id}/invoice`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const { order: o, issuer, buyer, tax, sacCode } = q.data!;
  return (
    <Card className="print:shadow-none">
      <CardHeader title={`Tax invoice ${o.invoiceNumber}`} description={`Issued ${fmtDate(o.paidAt)} · order ${o.code}`} action={<Button size="sm" variant="secondary" onClick={() => window.print()} className="print:hidden"><Printer className="h-4 w-4" /> Print</Button>} />
      <CardBody className="space-y-5 text-sm">
        {o.isDemo && <Badge tone="neutral">Sample invoice: not a real tax document</Badge>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div><p className="text-xs font-semibold uppercase text-slate-500">From</p><p className="font-semibold">{issuer.name}</p><p>GSTIN {issuer.gstin ?? 'to be added before launch'}</p><p>State: {issuer.state}</p></div>
          <div><p className="text-xs font-semibold uppercase text-slate-500">Bill to</p><p className="font-semibold">{buyer.legalName}</p><p>GSTIN {buyer.gstin ?? '—'}</p><p>{buyer.address}</p>{o.poNumber && <p>PO {o.poNumber}</p>}</div>
        </div>
        <Table head={['Description', 'SAC', 'Qty', 'Rate', 'Amount']}>
          <tr><Td>{o.plan.name} membership voucher ({o.plan.durationMonths} months from activation)</Td><Td>{sacCode}</Td><Td>{o.quantity}</Td><Td>{formatINR(o.unitPaise)}</Td><Td>{formatINR(o.unitPaise * o.quantity)}</Td></tr>
          {o.discountPaise > 0 && <tr><Td>Volume discount ({o.discountBps / 100}%)</Td><Td /><Td /><Td /><Td>−{formatINR(o.discountPaise)}</Td></tr>}
        </Table>
        <dl className="ml-auto max-w-xs space-y-1">
          <div className="flex justify-between"><dt>Taxable value</dt><dd>{formatINR(o.basePaise)}</dd></div>
          {tax.igstPaise > 0 ? <div className="flex justify-between"><dt>IGST {o.gstRateBps / 100}%</dt><dd>{formatINR(tax.igstPaise)}</dd></div> : <>
            <div className="flex justify-between"><dt>CGST {o.gstRateBps / 200}%</dt><dd>{formatINR(tax.cgstPaise)}</dd></div>
            <div className="flex justify-between"><dt>SGST {o.gstRateBps / 200}%</dt><dd>{formatINR(tax.sgstPaise)}</dd></div></>}
          <div className="flex justify-between border-t border-navy-100 pt-1 text-base font-bold text-navy"><dt>Total</dt><dd>{formatINR(o.totalPaise)}</dd></div>
        </dl>
        <p className="text-xs text-slate-500">Paid {fmtDate(o.paidAt)} (test mode). Membership vouchers are taxed when sold. The invoice format and tax treatment need review by a chartered accountant before launch.</p>
        <Link href="/portal/corporate/billing" className="text-sm font-semibold text-orange-600 hover:underline print:hidden">← All invoices</Link>
      </CardBody>
    </Card>
  );
}

function Inner() {
  const { org } = useCorp();
  const sp = useSearchParams();
  const id = sp.get('order');
  const q = useCorpOrders(org.id);
  if (id) return <InvoiceView orgId={org.id} id={id} />;
  const paid = (q.data ?? []).filter((o) => o.status === 'SUCCEEDED');
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Billing" title="Billing & invoices" description="Every membership purchase with its GST tax invoice." />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Card><CardBody><p className="text-xs text-slate-500">Total paid</p><p className="text-xl font-bold text-navy">{formatINR(paid.reduce((a, o) => a + o.totalPaise, 0))}</p></CardBody></Card>
        <Card><CardBody><p className="text-xs text-slate-500">GST paid</p><p className="text-xl font-bold text-navy">{formatINR(paid.reduce((a, o) => a + o.gstPaise, 0))}</p></CardBody></Card>
        <Card><CardBody><p className="text-xs text-slate-500">Cards bought</p><p className="text-xl font-bold text-navy">{paid.reduce((a, o) => a + o.quantity, 0)}</p></CardBody></Card>
      </div>
      <Card><CardBody>
        {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? (
          <EmptyState icon={<Receipt className="h-8 w-8" />} title="No purchases yet" action={<Link href="/portal/corporate/bulk-purchase" className="text-sm font-semibold text-orange-600 hover:underline">Buy memberships</Link>} />
        ) : (
          <Table head={['Order', 'Cards', 'Total', 'Status', '']}>
            {q.data!.map((o) => (
              <tr key={o.id}>
                <Td><p className="font-medium text-navy">{o.code}</p><p className="text-xs text-slate-500">{fmtDate(o.paidAt ?? o.createdAt)}{o.poNumber ? ` · PO ${o.poNumber}` : ''}</p></Td>
                <Td>{o.quantity} × {o.plan.name}</Td>
                <Td>{formatINR(o.totalPaise)}<p className="text-xs text-slate-500">incl. GST {formatINR(o.gstPaise)}</p></Td>
                <Td><Badge tone={o.status === 'SUCCEEDED' ? 'success' : o.status === 'FAILED' ? 'danger' : 'warning'}>{o.status === 'SUCCEEDED' ? 'Paid' : o.status === 'FAILED' ? 'Payment failed' : 'Awaiting payment'}</Badge></Td>
                <Td className="text-right">{o.invoiceNumber && <Link href={`/portal/corporate/billing?order=${o.id}`} className="text-sm font-semibold text-orange-600 hover:underline">Invoice</Link>}</Td>
              </tr>
            ))}
          </Table>
        )}
      </CardBody></Card>
    </div>
  );
}

export default function Billing() {
  return <Suspense fallback={<LoadingBlock rows={4} />}><Inner /></Suspense>;
}

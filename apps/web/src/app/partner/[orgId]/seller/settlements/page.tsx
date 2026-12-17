'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useOrg } from '../../org-context';
import { SellerTabs, pct, sellerKey } from '../shared';

interface Line { id: string; code: string; deliveredAt: string | null; settleAfter: string | null; settledAt: string | null; openReturns: number; refundedPaise: number; sellerValuePaise: number; platformFee: number; gst: number; tcs: number; tds: number; sellerNet: number; sellerNetPaise: number }
interface Data { totals: { settledPaise: number; dueNowPaise: number; inReturnWindowPaise: number; payableBalancePaise: number }; rates: { commissionBps: number; tcsBps: number; tdsBps: number }; lines: Line[]; note: string }

export default function Settlements() {
  const { org, canAdmin } = useOrg();
  const q = useQuery({ queryKey: sellerKey(org.id, 'settlements'), queryFn: () => api<Data>(`/orgs/${org.id}/mart/settlements`), enabled: canAdmin });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Payouts" description="HNW holds each payment until delivery and the return window close, then pays your share after commission and taxes." />
      <SellerTabs orgId={org.id} />
      {!canAdmin ? <Notice tone="info">Only store owners and admins can see payouts.</Notice> : q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (() => {
        const d = q.data!;
        return (
          <>
            <Notice tone="info">{d.note}</Notice>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Stat label="Settled to you" value={formatINR(d.totals.settledPaise)} hint="Recorded in HNW’s ledger" accent="green" />
              <Stat label="Due now" value={formatINR(d.totals.dueNowPaise)} hint="Return window closed" accent="gold" />
              <Stat label="In return window" value={formatINR(d.totals.inReturnWindowPaise)} hint="Paid once the window closes" />
              <Stat label="Ledger balance owed to you" value={formatINR(d.totals.payableBalancePaise)} />
            </div>
            <Card><CardHeader title="How your payout is worked out" /><CardBody className="text-sm text-slate-600">
              <p>Order value to you (after your coupons, plus delivery) − HNW commission {pct(d.rates.commissionBps)} − 18% GST on commission − GST TCS {pct(d.rates.tcsBps)} − income-tax TDS {pct(d.rates.tdsBps)}. TCS and TDS are deposited with the government against your GSTIN and PAN, and appear in your tax statements.</p>
            </CardBody></Card>
            <Card><CardHeader title="Delivered orders" /><CardBody className="p-0">
              {!d.lines.length ? <div className="p-5"><EmptyState title="No delivered orders yet" description="Payout lines appear once orders are delivered." /></div> : (
                <Table head={['Order', 'Value', 'Commission + GST', 'TCS + TDS', 'You get', 'Status']}>
                  {d.lines.map((l) => <tr key={l.id}><Td><Link href={`/partner/${org.id}/seller/orders/${l.id}`} className="font-medium text-navy underline">{l.code}</Link><p className="text-xs text-slate-500">Delivered {l.deliveredAt ? fmtDate(l.deliveredAt) : '—'}</p></Td><Td>{formatINR(l.sellerValuePaise)}</Td><Td>−{formatINR(l.platformFee + l.gst)}</Td><Td>−{formatINR(l.tcs + l.tds)}</Td><Td className="font-semibold">{formatINR(l.sellerNetPaise)}</Td><Td>{l.settledAt ? <Badge tone="success">Settled {fmtDate(l.settledAt)}</Badge> : l.openReturns ? <Badge tone="warning">Return open</Badge> : l.settleAfter && new Date(l.settleAfter) <= new Date() ? <Badge tone="gold">Due</Badge> : <Badge tone="neutral">After {l.settleAfter ? fmtDate(l.settleAfter) : '—'}</Badge>}</Td></tr>)}
                </Table>
              )}
            </CardBody></Card>
          </>
        );
      })()}
    </div>
  );
}

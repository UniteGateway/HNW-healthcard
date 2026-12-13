'use client';
import { useQuery } from '@tanstack/react-query';
import { Gift, Hourglass, IndianRupee, Landmark } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { useOrg } from '../../org-context';
import { LabTabs } from '../lab-tabs';

interface Settlements { lines: Array<{ id: string; code: string; feePaise: number; settledAt: string; tests: string[]; platformFee: number; gst: number; providerNet: number }>; totals: { gross: number; net: number; fees: number }; heldPaise: number; heldCount: number; benefitReports: number }

export default function LabSettlements() {
  const { org, canAdmin } = useOrg();
  const q = useQuery({ queryKey: ['lab', org.id, 'settlements'], queryFn: () => api<Settlements>(`/orgs/${org.id}/lab/settlements`), enabled: canAdmin });
  return (
    <div>
      <PageHeader eyebrow="Laboratory" title="Settlements" description="What members paid through HNW, the platform fee with GST, and what is owed to your lab. A payment is settled when its report is released." />
      <LabTabs orgId={org.id} />
      {!canAdmin ? <Notice tone="info" title="Administrators only">Ask a lab administrator to view settlements.</Notice> : q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (() => {
        const s = q.data!;
        return (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat icon={<Landmark />} accent="green" label="Owed to your lab" value={formatINR(s.totals.net)} hint={`${s.lines.length} settled bookings`} />
              <Stat icon={<IndianRupee />} label="Paid by members" value={formatINR(s.totals.gross)} />
              <Stat icon={<Hourglass />} accent="gold" label="Held until report" value={formatINR(s.heldPaise)} hint={`${s.heldCount} bookings`} />
              <Stat icon={<Gift />} accent="orange" label="Benefit reports" value={s.benefitReports} hint="Billed to HNW under your agreement" />
            </div>
            <Notice tone="info" title="Test mode">Payouts to your bank are not sent until a payment provider is connected. Amounts are recorded in the HNW ledger.</Notice>
            <Card>
              <CardHeader title="Settled bookings" description="Platform fee 10% plus 18% GST on the fee" />
              <CardBody>
                {!s.lines.length ? <EmptyState title="Nothing settled yet" /> : (
                  <Table head={['Booking', 'Settled', 'Paid', 'Fee + GST', 'To lab']}>
                    {s.lines.map((l) => <tr key={l.id}><Td><p className="font-mono text-xs">{l.code}</p><p className="text-xs text-slate-500">{l.tests.join(', ')}</p></Td><Td>{fmtDate(l.settledAt)}</Td><Td>{formatINR(l.feePaise)}</Td><Td>{formatINR(l.platformFee + l.gst)}</Td><Td className="font-semibold text-navy">{formatINR(l.providerNet)}</Td></tr>)}
                  </Table>
                )}
              </CardBody>
            </Card>
          </div>
        );
      })()}
    </div>
  );
}

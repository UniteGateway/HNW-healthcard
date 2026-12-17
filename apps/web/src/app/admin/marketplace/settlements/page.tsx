'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR, humanize } from '@/lib/format';
import { useMe, isAdmin } from '@/lib/session';
import { StatusBadge } from '@/components/status';

interface S {
  settled: Array<{ id: string; status: string; grossPaise: number; commissionPaise: number; commissionGstPaise: number; netPaise: number; payoutRef: string | null; paidAt: string | null; createdAt: string; booking: { code: string }; providerOrg: { displayName: string } }>;
  eligible: Array<{ id: string; code: string; status: string; totalPaise: number; paidPaise: number; refundedPaise: number; providerOrg: { displayName: string; platformFeeBps: number }; blockedReason: string | null }>;
  trialBalance: { accounts: Array<{ account: string; debitPaise: number; creditPaise: number }>; totals: { debit: number; credit: number }; balanced: boolean };
}

export default function Settlements() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ['admin', 'settlements'], queryFn: () => api<S>('/admin/settlements') });
  const settle = useMutation({ mutationFn: (id: string) => api(`/admin/bookings/${id}/settle`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries() });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const s = q.data!;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Finance" title="Settlements & ledger" description="Settlement moves held customer funds to provider payable, books the marketplace fee and GST on the fee, and issues a commission invoice. Payouts run through the sandbox gateway." />
      {settle.error && <Notice tone="danger">{(settle.error as Error).message}</Notice>}
      <Card>
        <CardHeader title={`Ready to settle (${s.eligible.length})`} />
        <CardBody>
          {s.eligible.length === 0 ? <p className="text-sm text-slate-500">Nothing awaiting settlement.</p> : (
            <Table head={['Booking', 'Provider', 'Collected (net of refunds)', 'Fee rate', '']}>
              {s.eligible.map((b) => (
                <tr key={b.id}>
                  <Td className="font-mono text-xs">{b.code}<p className="font-sans text-slate-500">{humanize(b.status)}</p></Td>
                  <Td>{b.providerOrg.displayName}</Td>
                  <Td>{formatINR(b.paidPaise - b.refundedPaise)}</Td>
                  <Td>{b.providerOrg.platformFeeBps / 100}%</Td>
                  <Td>{b.blockedReason ? <span className="text-xs text-warning">Blocked: {b.blockedReason}</span> : isAdmin(me) && <Button size="sm" loading={settle.isPending && settle.variables === b.id} onClick={() => settle.mutate(b.id)}>Settle</Button>}</Td>
                </tr>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Settlement history" />
        <CardBody>
          <Table head={['Booking', 'Provider', 'Gross', 'Fee + GST', 'Net', 'Status']}>
            {s.settled.map((x) => <tr key={x.id}><Td className="font-mono text-xs">{x.booking.code}</Td><Td>{x.providerOrg.displayName}</Td><Td>{formatINR(x.grossPaise)}</Td><Td>{formatINR(x.commissionPaise)} + {formatINR(x.commissionGstPaise)}</Td><Td className="font-semibold">{formatINR(x.netPaise)}</Td><Td><StatusBadge status={x.status} />{x.paidAt && <p className="text-xs text-slate-500">{fmtDate(x.paidAt)} · {x.payoutRef}</p>}</Td></tr>)}
          </Table>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Trial balance" description="Double-entry ledger; every posting must balance." action={<StatusBadge status={s.trialBalance.balanced ? 'BALANCED' : 'UNBALANCED'} />} />
        <CardBody>
          <Table head={['Account', 'Debits', 'Credits', 'Balance']}>
            {s.trialBalance.accounts.map((a) => <tr key={a.account}><Td className="font-mono text-xs">{a.account}</Td><Td>{formatINR(a.debitPaise)}</Td><Td>{formatINR(a.creditPaise)}</Td><Td>{formatINR(a.debitPaise - a.creditPaise)}</Td></tr>)}
            <tr className="font-semibold"><Td>Total</Td><Td>{formatINR(s.trialBalance.totals.debit)}</Td><Td>{formatINR(s.trialBalance.totals.credit)}</Td><Td>{formatINR(s.trialBalance.totals.debit - s.trialBalance.totals.credit)}</Td></tr>
          </Table>
        </CardBody>
      </Card>
    </div>
  );
}

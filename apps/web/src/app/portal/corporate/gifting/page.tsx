'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, PageHeader, Select, Table, Td, Textarea } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useCorpVouchers, type IssuedCode } from '@/lib/corporate';
import { CodeReveal, useCorp, VoucherBadge } from '@/components/corporate-ui';

export default function Gifting() {
  const { org, canOperate } = useCorp();
  const qc = useQueryClient();
  const all = useCorpVouchers(org.id);
  const [f, setF] = useState({ voucherId: '', recipientName: '', recipientPhone: '', message: '' });
  const [issued, setIssued] = useState<IssuedCode | null>(null);
  const send = useMutation({
    mutationFn: () => api<IssuedCode>(`/corporate/${org.id}/vouchers/${f.voucherId}/gift`, { body: { recipientName: f.recipientName, recipientPhone: f.recipientPhone, message: f.message } }),
    onSuccess: (c) => { qc.invalidateQueries({ queryKey: ['corp', org.id] }); setIssued(c); setF({ voucherId: '', recipientName: '', recipientPhone: '', message: '' }); },
  });
  const recall = useMutation({ mutationFn: (id: string) => api(`/corporate/${org.id}/vouchers/${id}/recall`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['corp', org.id] }) });
  const available = (all.data ?? []).filter((v) => v.status === 'AVAILABLE');
  const plans = [...new Map(available.map((v) => [v.plan.name, v])).values()];
  const gifts = (all.data ?? []).filter((v) => v.purpose === 'GIFT' && v.status !== 'AVAILABLE');
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Gift memberships" title="Gift a membership" description="Give one of your unused cards to a client, partner or anyone outside your roster. They activate it with their own HNW account." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader title="Send a gift" />
          <CardBody>
            {all.isLoading ? <LoadingBlock rows={3} /> : !available.length ? (
              <EmptyState icon={<Gift className="h-7 w-7" />} title="No unused cards" description="Buy memberships first; any unused card can be gifted." action={<Link href="/portal/corporate/bulk-purchase" className="text-sm font-semibold text-orange-600 hover:underline">Buy memberships</Link>} />
            ) : (
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
                <Field label="Card" htmlFor="gv" required><Select id="gv" value={f.voucherId} onChange={(e) => setF({ ...f, voucherId: e.target.value })} required><option value="">Choose a plan…</option>{plans.map((v) => <option key={v.id} value={available.find((a) => a.plan.name === v.plan.name)!.id}>{v.plan.name} ({available.filter((a) => a.plan.name === v.plan.name).length} unused)</option>)}</Select></Field>
                <Field label="Recipient’s name" htmlFor="gn" required><Input id="gn" value={f.recipientName} onChange={(e) => setF({ ...f, recipientName: e.target.value })} required minLength={2} /></Field>
                <Field label="Recipient’s mobile" htmlFor="gp" required hint="Kept encrypted; only the last 4 digits are shown to your team."><Input id="gp" inputMode="tel" value={f.recipientPhone} onChange={(e) => setF({ ...f, recipientPhone: e.target.value })} required /></Field>
                <Field label="Message (optional)" htmlFor="gm"><Textarea id="gm" rows={3} maxLength={300} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
                <Button type="submit" disabled={!canOperate} loading={send.isPending}><Gift className="h-4 w-4" /> Create gift code</Button>
                {send.error && <p className="text-sm text-danger" role="alert">{send.error instanceof ApiError ? send.error.message : 'Could not create the gift'}</p>}
              </form>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Gifts sent" />
          <CardBody>
            {all.error ? <ErrorState error={all.error} /> : !gifts.length ? <p className="text-sm text-slate-500">No gifts sent yet.</p> : (
              <Table head={['Recipient', 'Card', 'Status', '']}>
                {gifts.map((v) => (
                  <tr key={v.id}>
                    <Td><p className="font-medium">{v.recipientName}</p><p className="text-xs text-slate-500">{v.recipientMasked}</p></Td>
                    <Td>{v.plan.name}<p className="font-mono text-xs text-slate-500">{v.reference}</p></Td>
                    <Td><VoucherBadge status={v.status} />{v.status === 'ASSIGNED' && <p className="text-xs text-slate-500">until {fmtDate(v.expiresAt)}</p>}</Td>
                    <Td className="text-right">{canOperate && v.status === 'ASSIGNED' && <Button size="sm" variant="ghost" onClick={() => recall.mutate(v.id)}>Take back</Button>}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </CardBody>
        </Card>
      </div>
      <CodeReveal issued={issued} onClose={() => setIssued(null)} link="/membership/gift-redemption" />
    </div>
  );
}

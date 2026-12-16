'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, Send } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Table, Td, Textarea } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { RequireAuth } from '@/lib/session';
import { newKey, usePlans } from '@/lib/membership';
import type { IssuedCode, Quote, Voucher, VoucherOrder } from '@/lib/corporate';
import { CodeReveal, VoucherBadge } from '@/components/corporate-ui';

function SendModal({ voucher, onClose, onIssued }: { voucher: Voucher | null; onClose: () => void; onIssued: (c: IssuedCode) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ recipientName: '', recipientPhone: '', message: '' });
  const m = useMutation({ mutationFn: () => api<IssuedCode>(`/gifts/${voucher!.id}/send`, { body: f }), onSuccess: (c) => { qc.invalidateQueries({ queryKey: ['gifts'] }); setF({ recipientName: '', recipientPhone: '', message: '' }); onIssued(c); } });
  if (!voucher) return null;
  return (
    <Modal open onClose={onClose} title={`Send your ${voucher.plan.name} gift`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} disabled={f.recipientName.length < 2 || f.recipientPhone.length < 10} onClick={() => m.mutate()}><Send className="h-4 w-4" /> Create gift code</Button></>}>
      <div className="space-y-3">
        <Field label="Who is it for?" htmlFor="rn" required><Input id="rn" value={f.recipientName} onChange={(e) => setF({ ...f, recipientName: e.target.value })} /></Field>
        <Field label="Their mobile number" htmlFor="rp" required hint="Kept encrypted. We show only the last 4 digits."><Input id="rp" inputMode="tel" value={f.recipientPhone} onChange={(e) => setF({ ...f, recipientPhone: e.target.value })} /></Field>
        <Field label="Message (optional)" htmlFor="rm"><Textarea id="rm" rows={3} maxLength={300} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
        {m.error && <p className="text-sm text-danger" role="alert">{m.error instanceof ApiError ? m.error.message : 'Could not create the gift'}</p>}
      </div>
    </Modal>
  );
}

function Buy() {
  const qc = useQueryClient();
  const plans = usePlans();
  const [tier, setTier] = useState('GOLD');
  const [qty, setQty] = useState(1);
  const key = useMemo(() => newKey(), [tier, qty]); // eslint-disable-line react-hooks/exhaustive-deps
  const quote = useQuery({ queryKey: ['gift-quote', tier, qty], queryFn: () => api<Quote>(`/gifts/quote?tier=${tier}&quantity=${qty}`) });
  const buy = useMutation({
    mutationFn: async () => { const o = await api<VoucherOrder>('/gifts/orders', { body: { tier, quantity: qty, idempotencyKey: key } }); return api<VoucherOrder>(`/gifts/orders/${o.id}/pay`, { body: {} }); },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['gifts'] }),
  });
  const buyable = (plans.data ?? []).filter((p) => p.purchasable);
  return (
    <Card>
      <CardHeader title="Buy a gift membership" description="Pay now; they activate it with their own account whenever they’re ready (within 12 months)." />
      <CardBody className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Plan" htmlFor="gt"><Select id="gt" value={tier} onChange={(e) => setTier(e.target.value)}>{buyable.map((p) => <option key={p.tier} value={p.tier}>{p.name} · {formatINR(p.price.basePaise)} + GST</option>)}</Select></Field>
          <Field label="How many" htmlFor="gq" hint="Up to 5 at a time"><Select id="gq" value={qty} onChange={(e) => setQty(Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
        </div>
        {quote.data && <p className="flex justify-between rounded-2xl bg-slate-50 p-3 text-sm"><span>{quote.data.quantity} × {quote.data.plan.name} incl. GST {formatINR(quote.data.gstPaise)}</span><span className="font-bold text-navy">{formatINR(quote.data.totalPaise)}</span></p>}
        {quote.data && !quote.data.plan.priceApproved && <p className="text-xs text-amber-700">Price is indicative until HNW approves it.</p>}
        <Button variant="accent" loading={buy.isPending} onClick={() => buy.mutate()} disabled={!quote.data}><Gift className="h-4 w-4" /> Buy and pay {quote.data ? formatINR(quote.data.totalPaise) : ''} (test mode)</Button>
        {buy.isSuccess && <Notice tone="success">Paid. Your gift{qty > 1 ? 's are' : ' is'} below, ready to send.</Notice>}
        {buy.error && <Notice tone="danger">{buy.error instanceof ApiError ? buy.error.message : 'Payment failed'}{buy.error instanceof ApiError && buy.error.status === 403 && <> <Link href="/auth/mobile-otp" className="font-semibold underline">Verify your mobile</Link></>}</Notice>}
      </CardBody>
    </Card>
  );
}

function Gifts() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['gifts'], queryFn: () => api<{ vouchers: Voucher[]; orders: VoucherOrder[] }>('/gifts') });
  const [sending, setSending] = useState<Voucher | null>(null);
  const [issued, setIssued] = useState<IssuedCode | null>(null);
  const act = useMutation({ mutationFn: (v: { id: string; action: 'reissue' | 'recall' }) => api<IssuedCode | { ok: true }>(`/gifts/${v.id}/${v.action}`, { method: 'POST' }), onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['gifts'] }); if ('code' in r) setIssued(r); } });
  return (
    <Card>
      <CardHeader title="Your gifts" />
      <CardBody>
        {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.vouchers.length ? (
          <EmptyState icon={<Gift className="h-8 w-8" />} title="No gifts yet" description="Buy a gift membership for family or friends." />
        ) : (
          <Table head={['Gift', 'For', 'Status', '']}>
            {q.data!.vouchers.map((v) => (
              <tr key={v.id}>
                <Td><p className="font-medium text-navy">{v.plan.name}</p><p className="font-mono text-xs text-slate-500">{v.reference}</p>{v.isDemo && <Badge tone="neutral">Sample</Badge>}</Td>
                <Td>{v.recipientName ? <><p>{v.recipientName}</p><p className="text-xs text-slate-500">{v.recipientMasked}</p></> : <span className="text-slate-400">Not sent yet</span>}</Td>
                <Td><VoucherBadge status={v.status} />{(v.status === 'AVAILABLE' || v.status === 'ASSIGNED') && <p className="text-xs text-slate-500">until {fmtDate(v.expiresAt)}</p>}</Td>
                <Td className="whitespace-nowrap text-right">
                  {v.status === 'AVAILABLE' && <Button size="sm" onClick={() => setSending(v)}>Send</Button>}
                  {v.status === 'ASSIGNED' && <><Button size="sm" variant="secondary" onClick={() => act.mutate({ id: v.id, action: 'reissue' })}>New code</Button> <Button size="sm" variant="ghost" onClick={() => act.mutate({ id: v.id, action: 'recall' })}>Take back</Button></>}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </CardBody>
      <SendModal voucher={sending} onClose={() => setSending(null)} onIssued={(c) => { setSending(null); setIssued(c); }} />
      <CodeReveal issued={issued} onClose={() => setIssued(null)} link="/membership/gift-redemption" />
    </Card>
  );
}

export default function GiftMembershipPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Membership</p>
      <h1 className="text-3xl font-bold tracking-tight text-navy">Gift a membership</h1>
      <p className="mb-6 mt-1 text-sm text-slate-600">Give someone a year of HNW benefits. You get a code to send them; they activate it on their own account. Got a code? <Link href="/membership/gift-redemption" className="font-semibold text-orange-600 hover:underline">Redeem it here</Link>.</p>
      <RequireAuth>{() => <div className="space-y-6"><Buy /><Gifts /></div>}</RequireAuth>
    </div>
  );
}

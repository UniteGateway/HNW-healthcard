'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, CreditCard } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Table, Td } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { ago, fmtDate, formatINR } from '@/lib/format';
import { KioskHeader, LiveKioskGate, useKiosk } from '@/components/kiosk-ui';

interface Plan { tier: string; name: string; status: string; purchasable: boolean; price: { basePaise: number; totalPaise?: number; gstPaise?: number }; priceApproved: boolean; durationMonths: number }
interface Sale { id: string; code: string; kiosk: string; tier: string; buyerName: string; buyerMasked: string; totalPaise: number; commissionPaise: number; createdAt: string; activation: { status: string; redeemedAt: string | null; expiresAt: string } | null }
interface SaleResult { id: string; code: string; plan: { tier: string; name: string; durationMonths: number }; totalPaise: number; gstPaise: number; activationCode: string; buyerMasked: string; expiresAt: string }

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function SaleForm() {
  const { kiosk, profile } = useKiosk();
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ['membership', 'plans'], queryFn: () => api<Plan[]>('/membership/plans') });
  const [tier, setTier] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [key, setKey] = useState(newKey);
  const [done, setDone] = useState<SaleResult | null>(null);
  const sell = useMutation({
    mutationFn: () => api<SaleResult>('/kiosk/sales', { body: { kioskId: kiosk!.id, tier, buyerName: name, buyerPhone: phone, buyerConsent: consent, idempotencyKey: key } }),
    onSuccess: (r) => { setDone(r); qc.invalidateQueries({ queryKey: ['kiosk'] }); },
  });
  const reset = () => { setDone(null); setTier(''); setName(''); setPhone(''); setConsent(false); setKey(newKey()); sell.reset(); };
  if (plans.isLoading) return <LoadingBlock rows={4} />;
  if (plans.error) return <ErrorState error={plans.error} />;
  const sellable = plans.data!.filter((p) => p.purchasable && p.status === 'ACTIVE');
  const rate = profile.fees.saleCommissionBps / 100;
  return (
    <Card>
      <CardHeader title="Sell a membership" description={`The buyer pays HNW by card or UPI here; you earn ${rate}% of the price before GST. Cash isn’t accepted.`} />
      <CardBody className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-navy">Plan</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {sellable.map((p) => (
              <label key={p.tier} className={`cursor-pointer rounded-2xl p-4 ring-1 transition ${tier === p.tier ? 'bg-orange-50 ring-2 ring-orange-500' : 'ring-navy-100 hover:ring-navy-300'}`}>
                <input type="radio" name="tier" className="sr-only" checked={tier === p.tier} onChange={() => setTier(p.tier)} />
                <span className="flex items-center justify-between"><span className="font-semibold text-navy">{p.name}</span>{!p.priceApproved && <Badge tone="warning">Indicative</Badge>}</span>
                <span className="mt-1 block text-lg font-bold tabular-nums text-navy">{formatINR(p.price.basePaise)}<span className="text-xs font-normal text-slate-500"> + GST · {p.durationMonths} months</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Buyer’s name" htmlFor="bn"><Input id="bn" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" /></Field>
          <Field label="Buyer’s mobile" htmlFor="bp" hint="For the receipt. You’ll only see the last 4 digits afterwards."><Input id="bp" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} autoComplete="off" /></Field>
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I read the plan’s benefits and price to the buyer, and they agreed to buy. HNW will send them the receipt.</label>
        {sell.error && <p role="alert" className="text-sm text-red-700">{sell.error instanceof ApiError ? sell.error.message : 'Payment failed'}</p>}
        <Button variant="accent" loading={sell.isPending} disabled={!tier || name.trim().length < 2 || phone.length !== 10 || !consent} onClick={() => sell.mutate()}><CreditCard className="h-4 w-4" /> Take payment</Button>
        <p className="text-xs text-slate-500">Test mode: no real money moves until HNW connects its payment gateway.</p>
      </CardBody>
      <Modal open={!!done} onClose={reset} title="Payment received" footer={<Button onClick={reset}>Done</Button>}>
        {done && (
          <div className="space-y-4 text-sm text-slate-700">
            <p>{done.plan.name} membership sold to {done.buyerMasked} for <strong>{formatINR(done.totalPaise)}</strong> (incl. {formatINR(done.gstPaise)} GST). Receipt {done.code}.</p>
            <div className="rounded-2xl bg-navy-900 p-5 text-center text-white">
              <p className="text-xs uppercase tracking-wider text-white/60">Activation code</p>
              <p className="mt-1 font-mono text-2xl font-bold tracking-widest">{done.activationCode}</p>
              <button type="button" onClick={() => navigator.clipboard?.writeText(done.activationCode)} className="mt-2 inline-flex items-center gap-1 text-xs text-white/70 hover:text-white"><Copy className="h-3 w-3" /> Copy</button>
            </div>
            <Notice tone="warning" title="Give this code to the buyer now">It’s shown only once. They activate it in the HNW app under Membership → Redeem a gift membership, before {fmtDate(done.expiresAt)}. HNW support can reissue it if it’s lost.</Notice>
          </div>
        )}
      </Modal>
    </Card>
  );
}

function Sales() {
  const { org } = useKiosk();
  const q = useQuery({ queryKey: ['kiosk', org.id, 'sales'], queryFn: () => api<Sale[]>(`/orgs/${org.id}/kiosk/sales`) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} />;
  return (
    <Card>
      <CardHeader title="Your sales" description="Activation shows whether the buyer has turned on their card." />
      {q.data!.length ? (
        <Table head={['Receipt', 'Buyer', 'Plan', 'Paid', 'Your commission', 'Activation']}>
          {q.data!.map((s) => (
            <tr key={s.id}>
              <Td className="font-mono text-xs">{s.code}<span className="block font-sans text-slate-500">{ago(s.createdAt)} · {s.kiosk.replace(' (Sample)', '')}</span></Td>
              <Td>{s.buyerName}<span className="block text-xs text-slate-500">{s.buyerMasked}</span></Td>
              <Td>{s.tier.charAt(0) + s.tier.slice(1).toLowerCase()}</Td>
              <Td className="tabular-nums">{formatINR(s.totalPaise)}</Td>
              <Td className="tabular-nums">{formatINR(s.commissionPaise)}</Td>
              <Td>{s.activation?.status === 'REDEEMED' ? <Badge tone="success">Activated</Badge> : s.activation?.status === 'EXPIRED' ? <Badge tone="danger">Code expired</Badge> : <Badge tone="warning">Not yet</Badge>}</Td>
            </tr>
          ))}
        </Table>
      ) : <CardBody><p className="text-sm text-slate-500">No sales yet.</p></CardBody>}
    </Card>
  );
}

export default function MembershipSale() {
  return (
    <div>
      <KioskHeader title="Membership sale" description="Sell an HNW membership to a walk-in visitor. They activate it in the HNW app with a one-time code." />
      <LiveKioskGate><div className="space-y-6"><SaleForm /><Sales /></div></LiveKioskGate>
    </div>
  );
}

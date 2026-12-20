'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { BadgeIndianRupee, Clock, Copy, Share2, TrendingUp, Wallet } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select, Stat, Table, Td, buttonClass } from '@hnw/ui';
import { TIER_LABELS, type MembershipTier } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, formatINR, firstName } from '@/lib/format';
import { IMG, WelcomeBanner } from '@/components/visuals';
import { AgentStatusBadge, CommissionBadge, pct, type AgentProgram, type AgentView, type Commission, type Totals } from '@/components/agent-ui';

interface MeResp { agent: AgentView | null; totals?: Totals; salesThisMonth?: number; program: AgentProgram; tdsBps?: number; minPayoutPaise?: number }
interface Payout { id: string; code: string; grossPaise: number; tdsPaise: number; netPaise: number; method: string; reference: string | null; createdAt: string }

function ShareCard({ code }: { code: string }) {
  const [origin, setOrigin] = useState('https://www.hnw.one');
  const [copied, setCopied] = useState('');
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const link = `${origin}/membership?agent=${code}`;
  const copy = async (t: string, what: string) => { try { await navigator.clipboard.writeText(t); setCopied(what); setTimeout(() => setCopied(''), 2000); } catch { /* ignore */ } };
  const share = async () => { if (navigator.share) await navigator.share({ title: 'HNW membership', text: `Use my HNW sales partner code ${code}`, url: link }).catch(() => undefined); else copy(link, 'link'); };
  return (
    <Card>
      <CardHeader title="Your code and link" description="Members enter the code at checkout, or open your link. Their price doesn't change." />
      <CardBody className="grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="min-w-0 space-y-3">
          <p className="font-mono text-3xl font-semibold tracking-wider text-navy">{code}</p>
          <p className="break-all rounded-xl bg-soft px-3 py-2 text-sm text-slate-600">{link}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => copy(code, 'code')}><Copy className="h-4 w-4" aria-hidden />{copied === 'code' ? 'Copied' : 'Copy code'}</Button>
            <Button size="sm" variant="secondary" onClick={() => copy(link, 'link')}><Copy className="h-4 w-4" aria-hidden />{copied === 'link' ? 'Copied' : 'Copy link'}</Button>
            <Button size="sm" variant="accent" onClick={share}><Share2 className="h-4 w-4" aria-hidden />Share</Button>
          </div>
        </div>
        <div className="mx-auto rounded-2xl bg-white p-3 shadow-card ring-1 ring-black/5"><QRCodeSVG value={link} size={148} aria-label={`QR code for ${link}`} /></div>
      </CardBody>
    </Card>
  );
}

function PayoutDetails({ hint }: { hint: string | null }) {
  const qc = useQueryClient();
  const [method, setMethod] = useState<'UPI' | 'BANK'>('UPI');
  const [f, setF] = useState({ upiId: '', accountNumber: '', ifsc: '', holderName: '' });
  const save = useMutation({
    mutationFn: () => api('/agents/me/payout-details', { method: 'PUT', body: method === 'UPI' ? { method, upiId: f.upiId, holderName: f.holderName } : { method, accountNumber: f.accountNumber, ifsc: f.ifsc, holderName: f.holderName } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agent-me'] }); setF({ upiId: '', accountNumber: '', ifsc: '', holderName: '' }); },
  });
  return (
    <Card>
      <CardHeader title="Payout account" description={hint ? `Paid to ${hint}` : 'Add a UPI ID or bank account to receive commission.'} />
      <CardBody>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Method" htmlFor="pm"><Select id="pm" value={method} onChange={(e) => setMethod(e.target.value as 'UPI' | 'BANK')}><option value="UPI">UPI</option><option value="BANK">Bank account</option></Select></Field>
          {method === 'UPI'
            ? <Field label="UPI ID" htmlFor="upi"><Input id="upi" value={f.upiId} onChange={(e) => setF({ ...f, upiId: e.target.value })} placeholder="name@bank" autoComplete="off" /></Field>
            : <div className="grid gap-3 sm:grid-cols-2"><Field label="Account number" htmlFor="acc"><Input id="acc" inputMode="numeric" value={f.accountNumber} onChange={(e) => setF({ ...f, accountNumber: e.target.value })} autoComplete="off" /></Field><Field label="IFSC" htmlFor="ifsc"><Input id="ifsc" className="uppercase" value={f.ifsc} onChange={(e) => setF({ ...f, ifsc: e.target.value })} /></Field></div>}
          <Field label="Account holder name" htmlFor="hn"><Input id="hn" value={f.holderName} onChange={(e) => setF({ ...f, holderName: e.target.value })} /></Field>
          {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
          {save.isSuccess && <Notice tone="success">Saved. We sent you a security notice.</Notice>}
          <Button type="submit" loading={save.isPending} disabled={f.holderName.trim().length < 2}>{hint ? 'Change payout account' : 'Save payout account'}</Button>
        </form>
      </CardBody>
    </Card>
  );
}

function Dashboard() {
  const me = useQuery({ queryKey: ['agent-me'], queryFn: () => api<MeResp>('/agents/me') });
  const active = me.data?.agent?.status === 'ACTIVE' || me.data?.agent?.status === 'SUSPENDED';
  const sales = useQuery({ queryKey: ['agent-sales'], queryFn: () => api<Commission[]>('/agents/me/sales'), enabled: !!me.data?.agent });
  const payouts = useQuery({ queryKey: ['agent-payouts'], queryFn: () => api<Payout[]>('/agents/me/payouts'), enabled: !!me.data?.agent });
  if (me.isLoading) return <LoadingBlock rows={6} />;
  if (me.error) return <ErrorState error={me.error} onRetry={() => me.refetch()} />;
  const a = me.data!.agent;
  if (!a) return <EmptyState icon={<BadgeIndianRupee className="h-6 w-6" />} title="You're not a sales partner yet" description="Apply in a few minutes and start earning on every HNW card you sell." action={<Link href="/agents/apply" className={buttonClass({ variant: 'accent' })}>Apply now</Link>} />;
  if (a.status === 'PENDING' || a.status === 'REJECTED') return (
    <Card className="p-6"><p className="flex items-center gap-2 text-lg font-semibold text-navy">Application <AgentStatusBadge status={a.status} /></p>
      <p className="mt-2 text-sm text-slate-600">{a.status === 'PENDING' ? `We're reviewing your details. Your code ${a.code} will work once you're approved.` : a.reviewNote ?? 'Your application was not approved.'}</p>
      {a.status === 'REJECTED' && <Link href="/agents/apply" className={buttonClass({ className: 'mt-4' })}>Apply again</Link>}
    </Card>
  );
  const t = me.data!.totals ?? {};
  const rate = a.commissionBps != null ? `${pct(a.commissionBps)} on every card (your agreed rate)` : 'Standard rates per card';
  return (
    <div className="space-y-6">
      {a.status === 'SUSPENDED' && <Notice tone="danger" title="Your partner code is paused">{a.reviewNote ?? 'Contact HNW support.'} Commission already earned stays yours.</Notice>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="On hold" value={formatINR(t.HELD?.amountPaise ?? 0)} hint={`${t.HELD?.count ?? 0} ${(t.HELD?.count ?? 0) === 1 ? 'sale' : 'sales'} · cooling-off`} icon={<Clock className="h-5 w-5" />} accent="gold" />
        <Stat label="Ready to pay" value={formatINR(t.APPROVED?.amountPaise ?? 0)} hint={`Min payout ${formatINR(me.data!.minPayoutPaise ?? 0)}`} icon={<Wallet className="h-5 w-5" />} accent="orange" />
        <Stat label="Paid to you" value={formatINR(t.PAID?.amountPaise ?? 0)} hint={`${t.PAID?.count ?? 0} ${(t.PAID?.count ?? 0) === 1 ? 'sale' : 'sales'}`} icon={<BadgeIndianRupee className="h-5 w-5" />} accent="green" />
        <Stat label="Sales this month" value={me.data!.salesThisMonth ?? 0} hint={rate} icon={<TrendingUp className="h-5 w-5" />} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          {a.status === 'ACTIVE' && <ShareCard code={a.code} />}
          <Card>
            <CardHeader title="Your sales" description="Buyers are shown by initials only." />
            <CardBody>
              {sales.isLoading ? <LoadingBlock /> : !sales.data?.length ? <EmptyState title="No sales yet" description="Share your code to get started." /> : (
                <Table head={['Order', 'Card', 'Buyer', 'Commission', 'Status']}>
                  {sales.data.map((c) => (
                    <tr key={c.id}>
                      <Td><span className="font-medium text-navy">{c.orderCode}</span><span className="block text-xs text-slate-500">{fmtDate(c.createdAt)} · {c.orderKind.toLowerCase()}</span></Td>
                      <Td>{TIER_LABELS[c.tier as MembershipTier] ?? c.tier}</Td>
                      <Td>{c.buyerInitials}</Td>
                      <Td className="font-semibold">{formatINR(c.amountPaise)}<span className="block text-xs font-normal text-slate-500">{pct(c.rateBps)} of {formatINR(c.basePaise)}</span></Td>
                      <Td><CommissionBadge status={c.status} />{c.status === 'HELD' && <span className="block text-xs text-slate-500">Ready {fmtDate(c.releaseAt)}</span>}{c.reversedReason && <span className="block text-xs text-red-600">{c.reversedReason}</span>}</Td>
                    </tr>
                  ))}
                </Table>
              )}
            </CardBody>
          </Card>
        </div>
        <div className="space-y-6">
          <PayoutDetails hint={a.payoutHint} />
          <Card>
            <CardHeader title="Payouts" description={`TDS of ${pct(me.data!.tdsBps ?? 0)} is deducted under section 194H.`} />
            <CardBody>
              {!payouts.data?.length ? <p className="text-sm text-slate-500">No payouts yet.</p> : (
                <ul className="divide-y divide-slate-100">
                  {payouts.data.map((p) => (
                    <li key={p.id} className="py-3 text-sm"><p className="flex justify-between font-semibold text-navy"><span>{p.code}</span><span>{formatINR(p.netPaise)}</span></p><p className="text-xs text-slate-500">{fmtDate(p.createdAt)} · gross {formatINR(p.grossPaise)} − TDS {formatINR(p.tdsPaise)} · {p.method} {p.reference}</p></li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function AgentDashboardPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <RequireAuth>{(me) => (
        <>
          <WelcomeBanner image={IMG.partnerHandshake} eyebrow="Sales partner dashboard" title={`Hello, ${firstName(me.name)}`} description="Your code, sales, commission and payouts in one place." />
          <div className="mt-6"><Dashboard /></div>
        </>
      )}</RequireAuth>
    </div>
  );
}

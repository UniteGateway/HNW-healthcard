'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { Button, Card, Field, Input, Notice } from '@hnw/ui';
import type { MembershipTier } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import type { Me } from '@/lib/session';
import { MembershipCard } from '@/components/membership-card';

interface Check { plan: { tier: MembershipTier; name: string; durationMonths: number; familySeats: number }; purpose: 'EMPLOYEE' | 'GIFT'; from: string; message: string | null; expiresAt: string; needsSponsorAcknowledgement: boolean; blockedBy: string | null }
interface Done { id: string; cardNumber: string; plan: string; endsAt: string; sponsorName: string }

/** Shared by Gift redemption (M03-014) and Corporate activation (M03-016): check a code, then activate it. */
export function VoucherRedeem({ me, kind }: { me: Me; kind: 'gift' | 'corporate' }) {
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [holderName, setHolderName] = useState(me.name.replace(/ \(Sample\)$/, ''));
  const [city, setCity] = useState('');
  const [ack, setAck] = useState(false);
  const check = useMutation({ mutationFn: () => api<Check>('/vouchers/check', { body: { code } }) });
  const redeem = useMutation({ mutationFn: () => api<Done>('/vouchers/redeem', { body: { code, holderName, city, sponsorAcknowledged: ack } }), onSuccess: () => qc.invalidateQueries() });
  const err = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong');
  if (redeem.data) {
    const d = redeem.data;
    return (
      <Card className="p-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
        <h2 className="mt-3 text-2xl font-bold text-navy">Your {d.plan} membership is active</h2>
        <p className="mt-1 text-sm text-slate-600">Card {d.cardNumber} · valid until {fmtDate(d.endsAt)} · from {d.sponsorName}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3"><Link href="/membership/digital-card" className="font-semibold text-orange-600 hover:underline">Open your digital card</Link><Link href="/membership" className="font-semibold text-navy hover:underline">See your benefits</Link></div>
      </Card>
    );
  }
  const c = check.data;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
      <Card className="space-y-5 p-6">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); redeem.reset(); check.mutate(); }}>
          <Field label={kind === 'corporate' ? 'Activation code from your employer' : 'Gift code'} htmlFor="vcode" hint="It looks like HNWG-ABCD-EFGH-JKLM. Spaces and lower case are fine.">
            <div className="flex gap-2"><Input id="vcode" value={code} onChange={(e) => { setCode(e.target.value); check.reset(); }} autoComplete="off" className="font-mono uppercase" /><Button type="submit" loading={check.isPending} disabled={code.trim().length < 10}><KeyRound className="h-4 w-4" /> Check</Button></div>
          </Field>
          {check.error && <Notice tone="danger">{err(check.error)}</Notice>}
        </form>
        {c && (
          <div className="space-y-4 border-t border-navy-50 pt-5">
            <div className="rounded-2xl bg-navy-50 p-4 text-sm">
              <p className="font-semibold text-navy">{c.plan.name} membership · {c.plan.durationMonths} months</p>
              <p className="text-slate-600">{c.from}{c.plan.familySeats ? ` · covers up to ${c.plan.familySeats} family members` : ''}</p>
              {c.message && <p className="mt-2 italic text-slate-700">“{c.message}”</p>}
              <p className="mt-2 text-xs text-slate-500">Activate by {fmtDate(c.expiresAt)}. Your 12 months start the day you activate.</p>
            </div>
            {c.blockedBy ? <Notice tone="warning">{c.blockedBy}</Notice> : (
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); redeem.mutate(); }}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Name on card" htmlFor="hn" required><Input id="hn" value={holderName} onChange={(e) => setHolderName(e.target.value)} required minLength={2} /></Field>
                  <Field label="Your city" htmlFor="hc" required hint="Benefits depend on partners in your city"><Input id="hc" value={city} onChange={(e) => setCity(e.target.value)} required minLength={2} /></Field>
                </div>
                {c.needsSponsorAcknowledgement && (
                  <label className="flex gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-slate-700">
                    <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1 h-4 w-4" />
                    <span>I understand my employer paid for this card and will see that I activated it and when it ends. They will <strong>not</strong> see my health records, appointments, prescriptions or test results, and their usage reports show only totals for groups of 5 or more people.</span>
                  </label>
                )}
                <Button type="submit" variant="accent" loading={redeem.isPending} disabled={c.needsSponsorAcknowledgement && !ack}>Activate my membership</Button>
                {redeem.error && <p className="text-sm text-danger" role="alert">{err(redeem.error)}</p>}
              </form>
            )}
          </div>
        )}
      </Card>
      <div className="space-y-4">
        <MembershipCard tier={c?.plan.tier ?? 'GOLD'} holder={holderName || 'Your name'} />
        <p className="text-xs text-slate-500">{kind === 'corporate' ? 'Your employer pays for the membership. You keep it until its end date even if you change jobs.' : 'Nothing to pay. Benefits are offered only where HNW has an active partner agreement in your city.'}</p>
      </div>
    </div>
  );
}

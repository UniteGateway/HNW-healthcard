'use client';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { BadgeCheck, QrCode, ScanLine, ShieldAlert } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, LoadingBlock, Notice, Select, buttonClass } from '@hnw/ui';
import { BENEFIT_CATEGORY_LABELS, TIER_LABELS, type BenefitCategory, type MembershipTier } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth, type Me } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { MembershipCard } from '@/components/membership-card';
import type { MyBenefit } from '@/lib/membership';
import { ScanButton } from '@/components/qr-scanner';

interface Verification { valid: boolean; status: string; holder: string; cardLast4: string; tier: MembershipTier; planName: string; city: string; validUntil: string | null; isDemo: boolean; verifiedBy: string; benefits: Omit<MyBenefit, 'providerOrgId'>[] }

/** Accepts the full QR URL or just the token. */
const tokenFrom = (v: string) => {
  try {
    return new URL(v).searchParams.get('t') ?? v.trim();
  } catch {
    return v.trim();
  }
};

function Desk({ me }: { me: Me }) {
  const params = useSearchParams();
  const orgs = me.organizations.filter((o) => o.verificationStatus === 'VERIFIED' && o.role !== 'VIEWER');
  const [orgId, setOrgId] = useState(orgs[0]?.id ?? '');
  const [raw, setRaw] = useState(params.get('t') ?? '');
  const [note, setNote] = useState('');
  const verify = useMutation({ mutationFn: (token?: string) => api<Verification>('/membership/verify', { body: { token: tokenFrom(token ?? raw), orgId } }) });
  // A QR scanned with a phone camera opens this page with ?t=…; verify it straight away.
  const autoRan = useRef(false);
  useEffect(() => {
    if (!autoRan.current && params.get('t') && orgId) { autoRan.current = true; verify.mutate(undefined); }
  }, [params, orgId, verify]);
  const redeem = useMutation({
    mutationFn: (benefitId: string) => api<{ remaining: number | null }>('/membership/redeem', { body: { token: tokenFrom(raw), orgId, benefitId, note: note || undefined } }),
    onSuccess: () => { setNote(''); verify.mutate(undefined); },
  });
  if (!orgs.length) {
    return (
      <EmptyState icon={<ShieldAlert className="h-8 w-8" />} title="For verified partner desks only"
        description={params.get('t') ? 'This is an HNW member card. Only staff at an HNW-verified partner can check it. If it is your card, open it in your account.' : 'Sign in with a staff account of an HNW-verified hospital, lab or provider to verify member cards.'}
        action={<Link href="/membership/digital-card" className={buttonClass({ variant: 'secondary' })}>My digital card</Link>} />
    );
  }
  const v = verify.data;
  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <Card className="h-fit p-6">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); redeem.reset(); verify.mutate(undefined); }}>
          <Field label="Verifying for" htmlFor="org"><Select id="org" value={orgId} onChange={(e) => setOrgId(e.target.value)}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.displayName}</option>)}</Select></Field>
          <ScanButton onResult={(t) => { setRaw(t); redeem.reset(); verify.mutate(t); }} />
          <div className="flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />or<span className="h-px flex-1 bg-slate-200" /></div>
          <Field label="Card QR code" htmlFor="tok" hint="Use a handheld scanner or paste the code from the member's QR.">
            <Input id="tok" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="Scan or paste QR code" autoComplete="off" />
          </Field>
          <Button type="submit" variant="accent" className="w-full" loading={verify.isPending} disabled={tokenFrom(raw).length < 16}><ScanLine className="h-4 w-4" /> Verify card</Button>
        </form>
        <p className="mt-4 text-xs text-slate-500">Every check is recorded in the audit log. You will see initials only — never contact details or health records.</p>
      </Card>
      <div>
        {verify.error && <Notice tone="danger" title="Card not verified">{(verify.error as Error).message}</Notice>}
        {!v && !verify.error && (
          <Card className="grid place-items-center p-12 text-center">
            <QrCode className="h-12 w-12 text-navy-200" aria-hidden />
            <p className="mt-3 font-semibold text-navy">Scan a member card to begin</p>
            <p className="text-sm text-slate-500">Results show validity and the benefits your organisation can provide.</p>
          </Card>
        )}
        {v && (
          <Card className="overflow-hidden">
            <div className={`flex flex-wrap items-center gap-5 p-6 ${v.valid ? 'bg-emerald-50' : 'bg-red-50'}`}>
              <MembershipCard tier={v.tier} compact className="w-32" />
              <div className="flex-1">
                <p className={`flex items-center gap-2 text-lg font-bold ${v.valid ? 'text-emerald-800' : 'text-red-800'}`}>{v.valid ? <BadgeCheck className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}{v.valid ? 'Valid membership' : `Not valid — ${v.status.toLowerCase()}`}</p>
                <p className="text-sm text-slate-700">{v.holder} · {TIER_LABELS[v.tier]} · card •••• {v.cardLast4} · {v.city}</p>
                <p className="text-xs text-slate-500">Valid until {fmtDate(v.validUntil)}</p>
              </div>
              {v.isDemo && <Badge tone="warning">Sample card</Badge>}
            </div>
            <div className="p-6">
              <h2 className="font-semibold text-navy">Benefits you can provide</h2>
              {!v.valid ? <p className="mt-2 text-sm text-slate-500">No benefits can be recorded on an inactive card.</p> : v.benefits.length === 0 ? <p className="mt-2 text-sm text-slate-500">Your organisation has no active agreement covering this member's plan and city.</p> : (
                <>
                  <Field label="Note for the record (optional)" htmlFor="note" className="mt-3"><Input id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. General medicine OPD — Dr on duty" maxLength={300} /></Field>
                  <ul className="mt-4 space-y-3">
                    {v.benefits.map((b) => (
                      <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-soft p-4 ring-1 ring-navy-100/60">
                        <div>
                          <p className="font-semibold text-navy">{b.title}</p>
                          <p className="text-xs text-slate-500">{BENEFIT_CATEGORY_LABELS[b.category as BenefitCategory]} · {b.limitCount == null ? 'unlimited' : `${b.remaining} of ${b.limitCount} left`}</p>
                        </div>
                        <Button size="sm" variant="primary" loading={redeem.isPending && redeem.variables === b.id} disabled={b.remaining === 0} onClick={() => redeem.mutate(b.id)}>Record use</Button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {redeem.error && <Notice tone="danger" className="mt-4">{(redeem.error as Error).message}</Notice>}
              {redeem.isSuccess && <Notice tone="success" className="mt-4">Recorded. The member has been notified.</Notice>}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function QrVerificationPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Partner desk</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Member card verification</h1>
      <RequireAuth>{(me) => <Suspense fallback={<LoadingBlock />}><Desk me={me} /></Suspense>}</RequireAuth>
    </div>
  );
}

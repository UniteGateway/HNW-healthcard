'use client';
import Link from 'next/link';
import { AlertTriangle, BadgeCheck, CreditCard, Gift, IndianRupee, Users } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, Stat } from '@hnw/ui';
import { formatINR, fmtDate } from '@/lib/format';
import { useCorpDashboard } from '@/lib/corporate';
import { LinkButton } from '@/components/link-button';
import { GlassStat, IMG, WelcomeBanner } from '@/components/visuals';
import { PrivacyPromise, SampleNote, useCorp } from '@/components/corporate-ui';

export default function CorporateDashboard() {
  const { org, canAdmin, canOperate } = useCorp();
  const q = useCorpDashboard(org.id);
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const v = d.vouchers;
  const total = v.available + v.assigned + v.redeemed;
  const rate = d.activationRateBps == null ? '—' : `${Math.round(d.activationRateBps / 100)}%`;
  return (
    <div className="space-y-6">
      <WelcomeBanner image={IMG.familyHome} eyebrow="Corporate dashboard" title={d.org.displayName} description={`${d.employees.active} employees on your roster · ${d.spend.seats} memberships bought`}
        actions={<>{canAdmin && <LinkButton href="/portal/corporate/bulk-purchase" variant="accent">Buy memberships</LinkButton>}{canOperate && <LinkButton href="/portal/corporate/card-allocation" variant="secondary">Assign cards</LinkButton>}</>}
        aside={<div className="grid grid-cols-2 gap-3"><GlassStat label="Activated" value={v.redeemed} /><GlassStat label="Activation rate" value={rate} /></div>} />
      <SampleNote show={d.org.isDemo} />
      {d.org.verificationStatus !== 'VERIFIED' && <Notice tone="warning" title="Verification pending">You can add employees now. Buying memberships opens once HNW has verified your business and GST registration. <Link href={`/partner/${org.id}/verification`} className="font-semibold underline">Upload documents</Link></Notice>}
      {v.expiringSoon > 0 && <Notice tone="warning" title={`${v.expiringSoon} unused membership${v.expiringSoon > 1 ? 's' : ''} expire within 30 days`}>Unused cards expire 12 months after purchase. <Link href="/portal/corporate/card-allocation" className="font-semibold underline">Assign them now</Link></Notice>}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Ready to assign" value={v.available} icon={<CreditCard className="h-5 w-5" />} accent="navy" hint="Bought, not yet given to anyone" />
        <Stat label="Waiting for activation" value={v.assigned} icon={<AlertTriangle className="h-5 w-5" />} accent="gold" hint="Code sent, not used yet" />
        <Stat label="Activated" value={v.redeemed} icon={<BadgeCheck className="h-5 w-5" />} accent="green" hint={`of ${total} active cards`} />
        <Stat label="Total spend" value={formatINR(d.spend.totalPaise)} icon={<IndianRupee className="h-5 w-5" />} accent="orange" hint={`${d.spend.orders} paid orders, incl. GST`} />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Recently activated" description="Who started using the card you gave them" action={<Link href="/portal/corporate/hr-reports" className="text-sm font-semibold text-orange-600 hover:underline">Full report</Link>} />
          <CardBody>
            {d.recentActivations.length === 0 ? <EmptyState icon={<Users className="h-7 w-7" />} title="No activations yet" description="Once employees enter their code, they appear here." /> : (
              <ul className="divide-y divide-navy-50 text-sm">{d.recentActivations.map((a) => (
                <li key={a.reference} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0"><span className="block truncate font-medium text-navy">{a.who ?? 'Recipient'}</span><span className="text-xs text-slate-500">{a.plan.name} · {a.purpose === 'GIFT' ? 'gift' : 'employee'} · {a.reference}</span></span>
                  <span className="shrink-0 text-xs text-slate-500">{fmtDate(a.redeemedAt)}</span>
                </li>
              ))}</ul>
            )}
          </CardBody>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Card status" />
            <CardBody className="space-y-3 text-sm">
              {[['Activated', v.redeemed, 'bg-emerald-500'], ['Waiting for activation', v.assigned, 'bg-amber-400'], ['Ready to assign', v.available, 'bg-navy']].map(([l, n, c]) => (
                <div key={l as string}>
                  <div className="flex justify-between"><span>{l}</span><span className="font-semibold">{n as number}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${c}`} style={{ width: `${total ? ((n as number) / total) * 100 : 0}%` }} /></div>
                </div>
              ))}
              <p className="flex items-center gap-1.5 text-xs text-slate-500"><Gift className="h-3.5 w-3.5" /> {v.giftsSent} sent as gifts · {v.expired} expired unused</p>
            </CardBody>
          </Card>
          <PrivacyPromise className="flex" />
        </div>
      </div>
    </div>
  );
}

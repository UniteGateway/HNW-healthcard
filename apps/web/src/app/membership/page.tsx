'use client';
import Link from 'next/link';
import { ArrowRight, BarChart3, CreditCard, History, QrCode, RefreshCw, Sparkles, TrendingUp } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { useMe } from '@/lib/session';
import { useMyMembership, usePlans, fmtValid, type MyMembership } from '@/lib/membership';
import { fmtDate } from '@/lib/format';
import { MembershipCard } from '@/components/membership-card';
import { BenefitBalances, PlanCard, ProposedNotice } from '@/components/membership-ui';
import { IMG, PageHero } from '@/components/visuals';
import { StatusBadge } from '@/components/status';

function MyCard({ m }: { m: MyMembership }) {
  const daysLeft = m.endsAt ? Math.ceil((new Date(m.endsAt).getTime() - Date.now()) / 86_400_000) : null;
  const links = [
    { href: '/membership/digital-card', label: 'Digital card & QR', icon: QrCode },
    { href: '/membership/benefit-ledger', label: 'Benefit ledger', icon: History },
    { href: '/membership/upgrade', label: 'Upgrade', icon: TrendingUp },
    { href: '/membership/renewal', label: 'Renewal', icon: RefreshCw },
    { href: '/membership/transactions', label: 'Transactions', icon: CreditCard },
    { href: '/membership/usage-analytics', label: 'Usage analytics', icon: BarChart3 },
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <Card className="p-6">
        <MembershipCard tier={m.plan.tier} holder={m.holderName} number={m.cardNumber} validThru={fmtValid(m.endsAt)} />
        <div className="mt-5 flex items-center justify-between">
          <div>
            <p className="text-lg font-bold text-navy">{m.plan.name} member</p>
            <p className="text-sm text-slate-500">{m.city}{m.endsAt && ` · valid until ${fmtDate(m.endsAt)}`}{m.sponsorName && ` · paid for by ${m.sponsorName}`}</p>
          </div>
          <StatusBadge status={m.status} />
        </div>
        {m.status === 'PAID' && <Link href="/auth/digital-card-activation" className={buttonClass({ variant: 'accent', className: 'mt-4 w-full' })}>Activate your card</Link>}
        {m.status === 'PENDING_PAYMENT' && <Link href="/membership/transactions" className={buttonClass({ variant: 'accent', className: 'mt-4 w-full' })}>Complete payment</Link>}
        {daysLeft != null && daysLeft <= 30 && m.status !== 'PAID' && <Link href="/membership/renewal" className={buttonClass({ variant: 'accent', className: 'mt-4 w-full' })}>{daysLeft > 0 ? `Renew — ${daysLeft} days left` : 'Renew your membership'}</Link>}
        <nav className="mt-5 grid grid-cols-2 gap-2" aria-label="Membership">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="flex items-center gap-2 rounded-xl bg-soft px-3 py-2.5 text-sm font-medium text-navy ring-1 ring-navy-100/60 transition hover:bg-navy hover:text-white">
              <l.icon className="h-4 w-4 text-orange" aria-hidden /> {l.label}
            </Link>
          ))}
        </nav>
      </Card>
      <Card>
        <CardHeader title="Your benefits" description={`Live benefits for ${m.city}, with what you have left this period.`} action={m.isDemo ? <Badge tone="warning">Sample</Badge> : undefined} />
        <CardBody className="space-y-4">
          {m.status === 'ACTIVE' ? <BenefitBalances benefits={m.benefits} /> : <p className="text-sm text-slate-500">Benefits become available once your card is active.</p>}
          {m.pendingBenefits > 0 && <p className="text-xs text-slate-500">{m.pendingBenefits} further benefit(s) on your plan are in other cities or awaiting signed partner agreements and are not available yet.</p>}
        </CardBody>
      </Card>
    </div>
  );
}

export default function MembershipHome() {
  const { data: me } = useMe();
  const mine = useMyMembership(!!me);
  const plans = usePlans(mine.data?.city);
  const current = mine.data && mine.data.status !== 'CANCELLED' ? mine.data : null;
  return (
    <div>
      <PageHero image={IMG.heroFamily} eyebrow="HNW membership" title={<>One card for <span className="text-orange">Health &amp; Wealth</span></>} description="Choose the tier that fits your family. Benefits are delivered by verified partners and shown only where a signed agreement covers your city.">
        <div className="flex flex-wrap gap-2">
          <Link href="/membership/card-comparison" className={buttonClass({ variant: 'accent' })}>Compare cards <ArrowRight className="h-4 w-4" /></Link>
          <Link href="/membership/elite-preview" className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium text-white ring-1 ring-white/25 hover:bg-white/20"><Sparkles className="h-4 w-4 text-gold" /> Elite preview</Link>
        </div>
      </PageHero>
      <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6">
        {me && mine.isLoading && <LoadingBlock rows={4} />}
        {mine.error && <ErrorState error={mine.error} onRetry={() => mine.refetch()} />}
        {current && <section aria-labelledby="mine"><h2 id="mine" className="mb-4 text-2xl font-bold tracking-tight text-navy">Your membership</h2><MyCard m={current} /></section>}
        <section aria-labelledby="plans">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Plans</p>
              <h2 id="plans" className="text-2xl font-bold tracking-tight text-navy">{current ? 'Other tiers' : 'Choose your membership'}</h2>
              {!current && <p className="text-sm text-slate-500">Showing benefits for {mine.data?.city ?? 'all cities'}{!me && ' — sign in to see benefits for your city'}.</p>}
            </div>
            <Link href="/membership/card-comparison" className="text-sm font-semibold text-navy hover:text-orange-600">Full comparison →</Link>
          </div>
          {plans.isLoading ? <LoadingBlock rows={4} /> : plans.error ? <ErrorState error={plans.error} onRetry={() => plans.refetch()} /> : (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-5">
              {plans.data!.map((p) => (
                <PlanCard key={p.tier} plan={p} highlight={p.tier === 'PLATINUM' && !current} current={current?.plan.tier === p.tier}
                  action={p.purchasable && !current ? <Link href={`/auth/checkout?tier=${p.tier}`} className={buttonClass({ variant: p.tier === 'PLATINUM' ? 'accent' : 'primary', className: 'w-full' })}>Choose {p.name}</Link>
                    : p.purchasable && current && current.status === 'ACTIVE' && p.price.basePaise > current.plan.pricePaise ? <Link href={`/membership/upgrade?tier=${p.tier}`} className={buttonClass({ variant: 'secondary', className: 'w-full' })}>Upgrade to {p.name}</Link> : undefined} />
              ))}
            </div>
          )}
        </section>
        <ProposedNotice />
      </div>
    </div>
  );
}

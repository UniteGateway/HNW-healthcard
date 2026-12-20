'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BadgeIndianRupee, CheckCircle2, Clock, QrCode, Share2, ShieldCheck, UserPlus } from 'lucide-react';
import { Card, ErrorState, LoadingBlock, Notice, Table, Td, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { IMG, PageHero } from '@/components/visuals';
import { pct, type AgentProgram } from '@/components/agent-ui';

const STEPS = [
  { icon: UserPlus, title: 'Apply in 3 minutes', text: 'Verify your mobile, add your PAN for tax, and accept the code of conduct. HNW reviews every application.' },
  { icon: Share2, title: 'Share your code', text: 'Get a personal code, link and QR. Members enter it at checkout — their price never changes.' },
  { icon: Clock, title: 'Cooling-off period', text: 'Each sale is held while refunds are possible, then becomes ready to pay.' },
  { icon: BadgeIndianRupee, title: 'Get paid to your bank', text: 'Payouts go to your UPI or bank account after TDS, with a statement for every sale.' },
];

export default function AgentsLanding() {
  const p = useQuery({ queryKey: ['agent-program'], queryFn: () => api<AgentProgram>('/agents/program') });
  return (
    <div>
      <PageHero image={IMG.partnerConsult} eyebrow="Sales partner programme" title="Earn by helping families choose HNW" description="For individual agents, insurance advisors, pharmacies, societies and marketing firms. Earn a clear commission on every membership card you sell." size="lg" priority>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/agents/apply" className={buttonClass({ variant: 'accent', size: 'lg' })}>Become a sales partner</Link>
          <Link href="/agents/dashboard" className={buttonClass({ variant: 'secondary', size: 'lg', className: 'bg-white/10 text-white ring-white/30 hover:bg-white/20' })}>Partner dashboard</Link>
        </div>
      </PageHero>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <h2 className="text-center text-3xl font-semibold tracking-tight text-navy sm:text-4xl">How it works</h2>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <Card key={s.title} className="p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-50 text-orange-600"><s.icon className="h-5 w-5" aria-hidden /></span>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">Step {i + 1}</p>
              <h3 className="mt-1 text-lg font-semibold text-navy">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.text}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="bg-white py-14">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-navy">Commission per card</h2>
            <p className="mt-2 text-slate-600">Paid on the membership fee before GST, for new cards, renewals and upgrades bought with your code.</p>
            <div className="mt-6">
              {p.isLoading ? <LoadingBlock rows={4} /> : p.error ? <ErrorState error={p.error} /> : (
                <>
                  <Table head={['Card', 'Fee', 'Rate', 'You earn']}>
                    {p.data!.plans.map((pl) => (
                      <tr key={pl.tier}><Td className="font-medium text-navy">{pl.name}</Td><Td>{formatINR(pl.pricePaise)}</Td><Td>{pct(pl.rateBps)}</Td><Td className="font-semibold text-emerald-700">{formatINR(pl.commissionPaise)}</Td></tr>
                    ))}
                  </Table>
                  <ul className="mt-4 space-y-1.5 text-sm text-slate-600">
                    <li>• Held for {p.data!.holdDays} days while refunds are possible</li>
                    <li>• TDS of {pct(p.data!.tdsBps)} under section 194H is deducted and reported against your PAN</li>
                    <li>• Smallest payout {formatINR(p.data!.minPayoutPaise)}; a shared link is remembered for {p.data!.attributionDays} days</li>
                  </ul>
                </>
              )}
            </div>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] shadow-lift">
            <Image src={IMG.partnerSuccess} alt="Two colleagues celebrating at a desk" fill sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <Card className="p-6 sm:p-8">
            <h2 className="flex items-center gap-2 text-xl font-semibold text-navy"><ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden />Code of conduct</h2>
            <ul className="mt-4 space-y-3">
              {(p.data?.codeOfConduct ?? []).map((r) => <li key={r} className="flex gap-2.5 text-sm text-slate-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />{r}</li>)}
            </ul>
          </Card>
          <Card className="p-6 sm:p-8">
            <h2 className="flex items-center gap-2 text-xl font-semibold text-navy"><QrCode className="h-5 w-5 text-orange-600" aria-hidden />One level, no joining fee</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">You earn only on cards you sell yourself. There is no fee to join, nothing to buy, and no income from recruiting other partners. HNW is not a multi-level scheme.</p>
            <Notice tone="info" className="mt-4">Test mode: payouts are recorded in HNW&apos;s accounts until a payout provider is connected. Tax rates are to be confirmed by a chartered accountant.</Notice>
          </Card>
        </div>
      </section>
    </div>
  );
}

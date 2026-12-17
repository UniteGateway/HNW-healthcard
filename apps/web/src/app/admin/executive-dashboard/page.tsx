'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, CreditCard, FlaskConical, Gavel, Hospital, IndianRupee, ShieldAlert, Stethoscope, UserCheck, UserPlus, Users, Video } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Stat } from '@hnw/ui';
import { TIER_LABELS, type MembershipTier } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR, humanize } from '@/lib/format';
import { LinkButton } from '@/components/link-button';
import { GlassStat, IMG, WelcomeBanner } from '@/components/visuals';

type Streams = Record<'MEMBERSHIP' | 'TELE' | 'LAB' | 'MARKETPLACE', number>;
interface Exec {
  members: { total: number; new30: number; activeMemberships: number; byTier: Record<string, number> };
  revenue30: { gross: Streams; refunds: Streams; grossPaise: number; refundPaise: number; membershipGstPaise: number };
  care30: { opdAppointments: number; teleconsultations: number; labBookings: number; marketplaceBookings: number };
  providers: Record<string, { verified: number; pending: number; suspended: number }>;
  attention: { pendingProviders: number; pendingCredentials: number; overdueGrievances: number; dueDeletions: number; openDisputes: number; credentialsExpiringOrExpired: number };
  note: string;
}

const STREAM_LABEL: Record<keyof Streams, string> = { MEMBERSHIP: 'Memberships', TELE: 'Teleconsultations', LAB: 'Lab tests', MARKETPLACE: 'Infrastructure marketplace' };
const TIERS: MembershipTier[] = ['OXYGEN', 'SILVER', 'GOLD', 'PLATINUM', 'ELITE'];

export default function ExecutiveDashboard() {
  const q = useQuery({ queryKey: ['admin', 'executive'], queryFn: () => api<Exec>('/admin/executive') });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data!;
  const a = e.attention;
  const attention = [
    { n: a.pendingProviders, label: 'Providers waiting for approval', href: '/admin/marketplace/verifications', icon: <Hospital /> },
    { n: a.pendingCredentials, label: 'Licences and credentials to check', href: '/admin/marketplace/verifications', icon: <UserCheck /> },
    { n: a.credentialsExpiringOrExpired, label: 'Credentials expired or expiring within 30 days', href: '/admin/compliance', icon: <AlertTriangle /> },
    { n: a.overdueGrievances, label: 'Grievances past the 30-day deadline', href: '/admin/marketplace/support', icon: <ShieldAlert /> },
    { n: a.openDisputes, label: 'Open marketplace disputes', href: '/admin/marketplace/disputes', icon: <Gavel /> },
    { n: a.dueDeletions, label: 'Account deletions due', href: '/admin/marketplace/privacy', icon: <Users /> },
  ];
  const open = attention.filter((x) => x.n > 0);
  const maxTier = Math.max(1, ...TIERS.map((t) => e.members.byTier[t] ?? 0));
  const maxStream = Math.max(1, ...Object.values(e.revenue30.gross));
  return (
    <div className="space-y-6">
      <WelcomeBanner
        image={IMG.familyGenerations}
        eyebrow="HNW administration · last 30 days"
        title="Executive dashboard"
        description={open.length ? `${open.reduce((t, x) => t + x.n, 0)} item(s) need attention across ${open.length} queue(s).` : 'Every queue is clear.'}
        actions={<><LinkButton href="/admin/analytics" variant="accent">Open analytics</LinkButton><LinkButton href="/admin/compliance" variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">Compliance</LinkButton></>}
        aside={<div className="grid grid-cols-3 gap-2 sm:min-w-[360px]">
          <GlassStat label="Members" value={e.members.total} />
          <GlassStat label="Active cards" value={e.members.activeMemberships} />
          <GlassStat label="Gross (30d)" value={formatINR(e.revenue30.grossPaise).replace('.00', '')} />
        </div>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="New members (30 days)" value={e.members.new30} icon={<UserPlus />} accent="navy" />
        <Stat label="Collected (30 days)" value={formatINR(e.revenue30.grossPaise)} hint={`Includes ${formatINR(e.revenue30.membershipGstPaise)} GST on memberships`} icon={<IndianRupee />} accent="green" />
        <Stat label="Refunded (30 days)" value={formatINR(e.revenue30.refundPaise)} icon={<CreditCard />} accent="gold" />
        <Stat label="Needs attention" value={open.reduce((t, x) => t + x.n, 0)} tone={open.length ? 'alert' : 'default'} icon={<AlertTriangle />} accent="orange" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Needs attention" description="Each line opens the queue where it is handled." />
          <CardBody className="p-0">
            <ul className="divide-y divide-slate-100">
              {attention.map((x) => (
                <li key={x.label}>
                  <Link href={x.href} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <span className={`grid h-9 w-9 place-items-center rounded-xl [&_svg]:h-4 [&_svg]:w-4 ${x.n ? 'bg-orange-50 text-orange-600' : 'bg-slate-100 text-slate-400'}`} aria-hidden>{x.icon}</span>
                    <span className="flex-1 text-slate-700">{x.label}</span>
                    <span className={`tabular-nums font-semibold ${x.n ? 'text-navy' : 'text-slate-400'}`}>{x.n}</span>
                    <ArrowRight className="h-4 w-4 text-slate-300" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Active memberships by tier" description="Elite is a proposed tier." />
          <CardBody className="space-y-3">
            {TIERS.map((t) => {
              const n = e.members.byTier[t] ?? 0;
              return (
                <div key={t}>
                  <div className="flex justify-between text-sm"><span className="text-slate-600">{TIER_LABELS[t]}</span><span className="tabular-nums font-semibold text-navy">{n}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-navy" style={{ width: `${(n / maxTier) * 100}%` }} /></div>
                </div>
              );
            })}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Collected by service (30 days)" description="Before refunds." />
          <CardBody className="space-y-3">
            {(Object.keys(STREAM_LABEL) as Array<keyof Streams>).map((s) => (
              <div key={s}>
                <div className="flex justify-between text-sm"><span className="text-slate-600">{STREAM_LABEL[s]}</span><span className="tabular-nums font-semibold text-navy">{formatINR(e.revenue30.gross[s])}</span></div>
                <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-orange" style={{ width: `${(e.revenue30.gross[s] / maxStream) * 100}%` }} /></div>
                {e.revenue30.refunds[s] > 0 && <p className="mt-0.5 text-xs text-slate-500">Refunded {formatINR(e.revenue30.refunds[s])}</p>}
              </div>
            ))}
            <Notice tone="info">{e.note}</Notice>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Care delivered (30 days)" />
          <CardBody className="grid grid-cols-2 gap-3">
            <Stat label="OPD appointments" value={e.care30.opdAppointments} icon={<Hospital />} accent="navy" />
            <Stat label="Teleconsultations" value={e.care30.teleconsultations} icon={<Video />} accent="orange" />
            <Stat label="Lab bookings" value={e.care30.labBookings} icon={<FlaskConical />} accent="green" />
            <Stat label="Marketplace bookings" value={e.care30.marketplaceBookings} icon={<Stethoscope />} accent="gold" />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Provider network" description="Verified, waiting and suspended providers by type." action={<LinkButton href="/admin/marketplace/verifications" size="sm" variant="secondary">Partner approval</LinkButton>} />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-5 py-2 font-medium">Type</th><th className="px-5 py-2 text-right font-medium">Verified</th><th className="px-5 py-2 text-right font-medium">Waiting</th><th className="px-5 py-2 text-right font-medium">Suspended</th></tr></thead>
            <tbody>
              {Object.entries(e.providers).sort(([x], [y]) => x.localeCompare(y)).map(([type, p]) => (
                <tr key={type} className="border-t border-slate-100"><td className="px-5 py-2">{humanize(type)}</td><td className="px-5 py-2 text-right tabular-nums">{p.verified}</td><td className={`px-5 py-2 text-right tabular-nums ${p.pending ? 'font-semibold text-orange-600' : ''}`}>{p.pending}</td><td className="px-5 py-2 text-right tabular-nums">{p.suspended}</td></tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
}

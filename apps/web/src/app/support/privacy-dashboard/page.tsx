'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Download, Eye, KeyRound, ShieldCheck, Trash2, Users } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Stat } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, fmtDateTime, humanize } from '@/lib/format';

interface Privacy {
  account: { email: string; phone: string | null; phoneVerified: boolean; city: string | null; since: string; twoFactor: boolean; activeSessions: number };
  data: Array<{ key: string; label: string; count: number; href: string }>;
  consents: Array<{ purpose: string; granted: boolean; version: string; at: string }>;
  activeShares: number;
  recentAccess: Array<{ record: string; viewer: string; action: string; at: string }>;
  latestExport: { id: string; createdAt: string; available: boolean } | null;
  deletion: { scheduledFor: string } | null;
}

function Inner() {
  const q = useQuery({ queryKey: ['privacy'], queryFn: () => api<Privacy>('/me/privacy') });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data!;
  return (
    <div className="space-y-5">
      {p.deletion && <Notice tone="warning" title="Account deletion scheduled">Your account will be deleted on {fmtDate(p.deletion.scheduledFor)}. <Link href="/support/data-deletion" className="underline">Cancel deletion</Link></Notice>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<Users />} label="Doctors with access" value={p.activeShares} hint="Active record shares" />
        <Stat icon={<KeyRound />} accent={p.account.twoFactor ? 'green' : 'orange'} label="Two-factor sign-in" value={p.account.twoFactor ? 'On' : 'Off'} hint={p.account.twoFactor ? 'Protected' : 'Recommended'} />
        <Stat icon={<ShieldCheck />} accent="gold" label="Signed-in devices" value={p.account.activeSessions} />
        <Stat icon={<Download />} label="Last data export" value={p.latestExport ? fmtDate(p.latestExport.createdAt) : '—'} />
      </div>
      <Card>
        <CardHeader title="What HNW holds about you" description="Your health data is encrypted. It is never shared with advertisers, sellers or lenders." />
        <CardBody className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl bg-navy-50/60 p-3 text-sm sm:col-span-2"><p className="font-medium text-navy">Account</p><p className="text-slate-600">{p.account.email} · {p.account.phone ? `${p.account.phone}${p.account.phoneVerified ? ' (verified)' : ''}` : 'no mobile'} · {p.account.city ?? 'no city'} · member since {fmtDate(p.account.since)}</p></div>
          {p.data.map((d) => <Link key={d.key} href={d.href} className="flex items-center justify-between rounded-xl border border-navy-100 p-3 text-sm hover:border-orange"><span className="text-navy">{d.label}</span><span className="flex items-center gap-2 font-semibold text-navy">{d.count}<ArrowRight className="h-4 w-4 text-slate-400" /></span></Link>)}
        </CardBody>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Your consents" action={<Link href="/auth/consent-management" className="text-sm font-semibold text-orange-600 underline">Manage</Link>} />
          <CardBody className="space-y-2 text-sm">
            {p.consents.length === 0 ? <p className="text-slate-500">No consents recorded.</p> : p.consents.map((c) => <div key={c.purpose} className="flex items-center justify-between"><span>{humanize(c.purpose)}</span><span className="flex items-center gap-2 text-xs text-slate-500">{fmtDate(c.at)}<Badge tone={c.granted ? 'success' : 'neutral'}>{c.granted ? 'Given' : 'Withdrawn'}</Badge></span></div>)}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent views of your records" action={<Link href="/diagnostics/records/consent-history" className="text-sm font-semibold text-orange-600 underline">Full history</Link>} />
          <CardBody className="space-y-2 text-sm">
            {p.recentAccess.length === 0 ? <p className="text-slate-500">No one has opened your records.</p> : p.recentAccess.map((a, i) => <div key={i} className="flex gap-2"><Eye className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><span><b className="text-navy">{a.viewer}</b> · {a.action} · {a.record}<span className="block text-xs text-slate-500">{fmtDateTime(a.at)}</span></span></div>)}
          </CardBody>
        </Card>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/support/data-export" className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 hover:shadow-lift"><Download className="h-5 w-5 text-orange" /><span><span className="block font-semibold text-navy">Download a copy of your data</span><span className="text-sm text-slate-600">Ready in seconds, available for 7 days</span></span></Link>
        <Link href="/support/data-deletion" className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 hover:shadow-lift"><Trash2 className="h-5 w-5 text-red-600" /><span><span className="block font-semibold text-navy">Delete your account</span><span className="text-sm text-slate-600">After 14 days, with what the law requires kept</span></span></Link>
      </div>
    </div>
  );
}

export default function PrivacyDashboard() {
  return (
    <div>
      <PageHeader eyebrow="Privacy" title="Privacy dashboard" description="Your data, your consents and who has seen your records — under India's Digital Personal Data Protection Act." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

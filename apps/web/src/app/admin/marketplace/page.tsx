'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BadgeCheck, FileCheck2, Gavel, IndianRupee, LayoutGrid, Scale, Siren, Wallet } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Stat } from '@hnw/ui';
import { STATUS_LABELS, VERTICAL_LABELS, type Vertical } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR, humanize } from '@/lib/format';
import { useMe, isAdmin } from '@/lib/session';
import { RevenueChart } from '@/components/charts';
import { LinkButton } from '@/components/link-button';
import { GlassStat, IMG, VERTICAL_IMAGE, WelcomeBanner } from '@/components/visuals';

interface O { organizations: Record<string, number>; pendingCredentials: number; pendingListings: number; openDisputes: number; emergencyOpen: number; awaitingSettlement: number; bookingsByStatus: Record<string, number>; gmvPaise: number; ledgerBalanced: boolean }
interface A { revenueByMonth: Array<{ month: string; revenuePaise: number }>; byVertical: Array<{ vertical: Vertical; bookings: number; valuePaise: number; b2b: number; b2c: number; utilizationPct: number }> }

export default function AdminOverview() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api<O>('/admin/overview') });
  const an = useQuery({ queryKey: ['admin', 'analytics'], queryFn: () => api<A>('/admin/analytics') });
  const expire = useMutation({ mutationFn: () => api<{ expired: number }>('/admin/jobs/expire', { method: 'POST' }), onSuccess: () => qc.invalidateQueries() });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data!;
  const queue = (o.organizations.PENDING ?? 0) + o.pendingListings + o.openDisputes;
  const totalBookings = Object.values(o.bookingsByStatus).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-6">
      <WelcomeBanner
        image={IMG.hospital}
        eyebrow="HNW administration · overview"
        title="Marketplace operations"
        description={queue ? `${queue} item(s) are waiting in the review queues.` : 'All review queues are clear.'}
        actions={<>
          <LinkButton href="/admin/marketplace/verifications" variant="accent">Review providers</LinkButton>
          {isAdmin(me) && <Button variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20" loading={expire.isPending} onClick={() => expire.mutate()}>Run expiry job now</Button>}
        </>}
        aside={<div className="grid grid-cols-3 gap-2 sm:min-w-[360px]">
          <GlassStat label="Verified providers" value={o.organizations.VERIFIED ?? 0} />
          <GlassStat label="Bookings" value={totalBookings} />
          <GlassStat label="Ledger" value={o.ledgerBalanced ? 'Balanced' : 'Check'} />
        </div>}
      />
      {expire.data && <Notice tone="success">Expired {expire.data.expired} stale booking(s) and released their capacity.</Notice>}
      {!o.ledgerBalanced && <Notice tone="danger" title="Ledger out of balance">Debits do not equal credits. Investigate before running settlements.</Notice>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/admin/marketplace/verifications"><Stat icon={<FileCheck2 />} label="Providers awaiting verification" value={o.organizations.PENDING ?? 0} tone={o.organizations.PENDING ? 'alert' : 'default'} hint={`${o.pendingCredentials} documents pending`} /></Link>
        <Link href="/admin/marketplace/listings"><Stat icon={<LayoutGrid />} label="Listings to review" value={o.pendingListings} tone={o.pendingListings ? 'alert' : 'default'} /></Link>
        <Link href="/admin/marketplace/disputes"><Stat icon={<Gavel />} label="Open disputes" value={o.openDisputes} tone={o.openDisputes ? 'alert' : 'default'} /></Link>
        <Link href="/admin/marketplace/settlements"><Stat icon={<Wallet />} accent="gold" label="Awaiting settlement" value={o.awaitingSettlement} /></Link>
        <Link href="/admin/marketplace/bookings?urgency=EMERGENCY"><Stat icon={<Siren />} accent={o.emergencyOpen ? 'red' : 'navy'} label="Emergency requests open" value={o.emergencyOpen} hint="Not guaranteed — monitor responses" /></Link>
        <Stat icon={<IndianRupee />} accent="green" label="GMV (completed)" value={formatINR(o.gmvPaise)} />
        <Stat icon={<BadgeCheck />} accent="green" label="Verified providers" value={o.organizations.VERIFIED ?? 0} />
        <Stat icon={o.ledgerBalanced ? <Scale /> : <AlertTriangle />} accent={o.ledgerBalanced ? 'green' : 'red'} label="Ledger" value={o.ledgerBalanced ? 'Balanced' : 'Unbalanced'} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <Card>
          <CardHeader title="Completed booking value by month" description="Last 12 months, all verticals." action={<Link href="/admin/marketplace/analytics" className="text-sm font-medium text-orange-600 hover:underline">Analytics →</Link>} />
          <CardBody>{an.data ? <RevenueChart data={an.data.revenueByMonth} /> : an.error ? <ErrorState error={an.error} /> : <LoadingBlock rows={4} />}</CardBody>
        </Card>
        <Card>
          <CardHeader title="Verticals" description="Bookings, value and utilisation." />
          <CardBody className="space-y-4">
            {an.data?.byVertical.map((v) => (
              <div key={v.vertical} className="flex items-center gap-3">
                <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-navy-50" style={{ backgroundImage: `url(${VERTICAL_IMAGE[v.vertical]})`, backgroundSize: 'cover', backgroundPosition: 'center' }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-navy">{VERTICAL_LABELS[v.vertical]}</p>
                    <p className="shrink-0 text-xs text-slate-500">{formatINR(v.valuePaise)}</p>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-navy-50"><div className="h-full rounded-full bg-gradient-to-r from-navy to-navy-400" style={{ width: `${v.utilizationPct}%` }} /></div>
                    <span className="w-24 shrink-0 text-right text-xs text-slate-500">{v.utilizationPct}% · {v.bookings} bk</span>
                  </div>
                </div>
              </div>
            )) ?? <LoadingBlock rows={4} />}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Bookings by status" description="Select a status to open the filtered booking list." />
        <CardBody className="flex flex-wrap gap-2 text-sm">
          {Object.entries(o.bookingsByStatus).map(([s, n]) => (
            <Link key={s} href={`/admin/marketplace/bookings?status=${s}`} className="inline-flex items-center gap-2 rounded-full bg-soft px-3 py-1.5 ring-1 ring-navy-100/70 transition hover:bg-navy hover:text-white">
              {STATUS_LABELS[s as keyof typeof STATUS_LABELS] ?? humanize(s)} <strong className="rounded-full bg-white px-1.5 text-xs text-navy">{n}</strong>
            </Link>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}

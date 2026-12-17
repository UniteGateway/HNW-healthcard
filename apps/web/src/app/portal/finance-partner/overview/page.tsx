'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Banknote, CalendarClock, FileHeart, FileSearch, Inbox, PhoneCall, Scale, ShieldCheck } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Stat, Table, Td } from '@hnw/ui';
import { PARTNER_KIND_LABEL, type PartnerKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { FinHeader, useFinOrg } from '@/components/finance-partner-ui';
import { STATUS_TONE } from '@/components/wealth-ui';
import { ManageBooking } from './booking';

interface Overview { kind: PartnerKind | null; verificationStatus: string; products: Record<string, number>; queue: { newLeads: number; kyc: number; waitingOnApplicant: number; underwriting: number; toComplete: number; claimsOpen: number; claimsOverdue: number }; policies: number;
  bookings: Array<{ id: string; code: string; status: string; preferredDate: string; preferredSlot: string; scheduledAt: string | null; note: string | null; topic: string; name: string; phone: string | null }> }

export default function FinOverview() {
  const { org } = useFinOrg();
  const q = useQuery({ queryKey: ['fin', org.id, 'overview'], queryFn: () => api<Overview>(`/orgs/${org.id}/finance/overview`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!, k = d.queue;
  const tiles = [
    { href: 'consented-leads', label: 'New callback requests', value: k.newLeads, icon: PhoneCall },
    { href: 'kyc-review', label: 'Waiting for KYC', value: k.kyc, icon: FileSearch },
    { href: 'underwriting', label: 'Ready to underwrite', value: k.underwriting, icon: Scale },
    { href: 'disbursement-tracking', label: 'Accepted — to complete', value: k.toComplete, icon: Banknote },
    { href: 'applications?status=OPEN', label: 'Waiting on applicant', value: k.waitingOnApplicant, icon: Inbox },
    { href: 'claims', label: 'Open claims', value: k.claimsOpen, icon: FileHeart },
  ];
  return (
    <div>
      <FinHeader title={`Welcome, ${org.displayName.replace(/ \(Sample\)$/, '')}`} description={d.kind ? `${PARTNER_KIND_LABEL[d.kind]} · ${d.products.LIVE ?? 0} live products` : 'Finish your verification to start.'} />
      <div className="space-y-6">
        {d.verificationStatus !== 'VERIFIED' && <Notice tone="warning" title="Not verified yet">Members can’t see your products until HNW verifies your regulator registration. <Link href="/portal/finance-partner/verification" className="underline">Go to verification</Link>.</Notice>}
        {k.claimsOverdue > 0 && <Notice tone="danger" title={`${k.claimsOverdue} claim decision${k.claimsOverdue > 1 ? 's are' : ' is'} overdue`}><span className="flex gap-2"><AlertTriangle className="h-4 w-4 shrink-0" /> IRDAI expects a decision within 30 days of the last document. <Link href="/portal/finance-partner/claims" className="underline">Review claims</Link>.</span></Notice>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((t) => (
            <Link key={t.href} href={`/portal/finance-partner/${t.href}`} className="rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">
              <Stat label={t.label} value={t.value} icon={<t.icon className="h-5 w-5" />} tone={t.value > 0 && ['consented-leads', 'kyc-review', 'underwriting', 'disbursement-tracking'].includes(t.href) ? 'alert' : undefined} />
            </Link>
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="Products" action={<Link href="/portal/finance-partner/offers" className="text-sm font-semibold text-orange-600 hover:underline">Manage</Link>} /><CardBody className="flex flex-wrap gap-2">
            {Object.keys(d.products).length ? Object.entries(d.products).map(([s, n]) => <Badge key={s} tone={STATUS_TONE[s]}>{n} {s.toLowerCase().replace('_', ' ')}</Badge>) : <p className="text-sm text-slate-500">No products yet.</p>}
            {d.policies > 0 && <p className="flex w-full items-center gap-1.5 pt-2 text-sm text-slate-600"><ShieldCheck className="h-4 w-4" /> {d.policies} active policies issued through HNW</p>}
          </CardBody></Card>
          <Card><CardHeader title="Advice sessions" description="Requests from members for your advisory products." />
            {!d.bookings.length ? <CardBody><p className="text-sm text-slate-500">No open requests.</p></CardBody> : (
              <Table head={['Member', 'When', 'Topic', '']}>
                {d.bookings.map((b) => (
                  <tr key={b.id}>
                    <Td className="font-medium">{b.name}<span className="block text-xs text-slate-500">{b.phone}</span></Td>
                    <Td className="text-xs"><CalendarClock className="mr-1 inline h-3.5 w-3.5" />{b.scheduledAt ? new Date(b.scheduledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : `${fmtDate(b.preferredDate)} · ${b.preferredSlot.toLowerCase()}`}</Td>
                    <Td className="max-w-[220px] text-xs">{b.topic}</Td>
                    <Td><ManageBooking b={b} /></Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

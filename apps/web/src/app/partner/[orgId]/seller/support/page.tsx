'use client';
import Link from 'next/link';
import { Card, CardBody, CardHeader, PageHeader } from '@hnw/ui';
import { LinkButton } from '@/components/link-button';
import { useOrg } from '../../org-context';
import { SellerTabs } from '../shared';

const GUIDES: Array<[string, string]> = [
  ['Getting verified', 'Upload your business registration and GST certificate under Verification. Food sellers also add an FSSAI licence. HNW checks documents within 2 working days.'],
  ['Listing rules', 'Describe ingredients, size and use. Products must not claim to cure, treat or prevent disease, promise weight loss, or replace medicines. Medicines, tobacco, alcohol and vapes are not allowed.'],
  ['Order timelines', 'Accept within 24 hours and ship within your dispatch time. Late or declined orders lower your standing and can pause your store.'],
  ['Returns', 'Members can return items within the window you set (food only if damaged, wrong or expired). Decide within 3 working days. Rejections need a reason.'],
  ['Payouts', 'HNW pays your share after delivery and the return window close, minus commission, GST on commission, TCS and TDS. Payouts to your bank start once HNW connects its payment provider.'],
  ['Member data', 'Use a member’s name, phone and address only to deliver their order. Don’t contact members for marketing or keep their details after delivery.'],
];

export default function SellerSupport() {
  const { org } = useOrg();
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Seller help" description="Guides for running your HNWmart store, and how to reach HNW’s seller support." />
      <SellerTabs orgId={org.id} />
      <div className="grid gap-4 md:grid-cols-2">{GUIDES.map(([t, b]) => <Card key={t}><CardHeader title={t} /><CardBody className="text-sm text-slate-600">{b}</CardBody></Card>)}</div>
      <Card><CardBody className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-700">Need help with an order, payout or a takedown? Raise a request and quote your order or product name.</p><div className="flex gap-2"><LinkButton href="/support/support-ticket" variant="accent">Contact seller support</LinkButton><Link href={`/partner/${org.id}/verification`} className="inline-flex h-10 items-center rounded-full px-4 text-sm font-medium text-navy ring-1 ring-navy-100">Verification</Link></div></CardBody></Card>
    </div>
  );
}

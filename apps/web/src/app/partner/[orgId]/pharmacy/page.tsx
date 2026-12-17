'use client';
import Link from 'next/link';
import { AlertTriangle, ClipboardCheck, FileCheck2, IndianRupee, MessageCircleQuestion, Package, PackageX, Pill, Truck } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, Stat, Table, Td } from '@hnw/ui';
import { fmtDate, formatINR } from '@/lib/format';
import { pct } from '@/lib/pharmacy';
import { GlassStat, IMG, WelcomeBanner } from '@/components/visuals';
import { LinkButton } from '@/components/link-button';
import { useOrg } from '../org-context';
import { PharmacyTabs, useOverview } from './shared';

export default function PharmacyOverview() {
  const { org } = useOrg();
  const q = useOverview(org.id);
  const base = `/partner/${org.id}/pharmacy`;
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const k = d.queue;
  return (
    <div className="space-y-6">
      <WelcomeBanner image={IMG.pharmacy} eyebrow="Pharmacy dashboard" title={d.org.displayName} description={`${d.org.city} · HNW commission ${pct(d.org.commissionBps)} on medicines · delivery free for members for now`}
        actions={<>{k.rxPending > 0 && <LinkButton href={`${base}/prescriptions`} variant="accent">Check {k.rxPending} prescription{k.rxPending === 1 ? '' : 's'}</LinkButton>}<Link href={`${base}/orders`} className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium text-white ring-1 ring-white/25 hover:bg-white/20">All orders</Link></>}
        aside={<div className="flex flex-wrap gap-3"><GlassStat label="Sales, 30 days" value={formatINR(d.sales30.totalPaise)} /><GlassStat label="Delivered orders" value={d.sales30.orders} /><GlassStat label="Medicines listed" value={d.products} /></div>} />
      <PharmacyTabs orgId={org.id} />
      {d.org.verificationStatus !== 'VERIFIED' && <Notice tone="warning" title="Not live yet">Members can’t see or order from your pharmacy until HNW verifies your retail drug licence, GST registration and pharmacist. <Link href={`/partner/${org.id}/verification`} className="font-semibold underline">Finish verification</Link></Notice>}
      {!d.salesEnabled && <Notice tone="danger">HNW has paused online medicine orders across the platform. Existing orders can still be completed.</Notice>}
      {!d.iAmPharmacist && k.rxPending > 0 && <Notice tone="info">Only your registered pharmacist can approve prescriptions. Ask them to sign in with their own HNW account.</Notice>}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat icon={<FileCheck2 />} label="Prescriptions to check" value={k.rxPending} tone={k.rxPending ? 'alert' : 'default'} accent="orange" />
        <Stat icon={<ClipboardCheck />} label="Orders to accept" value={k.toAccept} tone={k.toAccept ? 'alert' : 'default'} />
        <Stat icon={<Package />} label="To pack" value={k.toPack} accent="gold" />
        <Stat icon={<Truck />} label="Ready to send" value={k.toDispatch} hint={`${k.onTheWay} on the way`} />
        <Stat icon={<PackageX />} label="Return requests" value={k.returnsOpen} tone={k.returnsOpen ? 'alert' : 'default'} />
        <Stat icon={<MessageCircleQuestion />} label="Member questions" value={k.questionsOpen} />
        <Stat icon={<IndianRupee />} label="Sales, 30 days" value={formatINR(d.sales30.totalPaise)} accent="gold" />
        <Stat icon={<Pill />} label="Medicines listed" value={d.products} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader title="Running low" description="Sellable stock under 10 packs" action={<Link href={`${base}/inventory`} className="text-sm font-medium text-orange-600 hover:underline">Inventory</Link>} />
          <CardBody className="p-0">{!d.lowStock.length ? <div className="p-6"><EmptyState icon={<Pill className="h-8 w-8" />} title="Stock looks healthy" /></div> : (
            <Table head={['Medicine', 'Sellable packs']}>{d.lowStock.map((l) => <tr key={l.productId}><Td>{l.name}</Td><Td>{l.stock === 0 ? <Badge tone="danger">Out of stock</Badge> : l.stock}</Td></tr>)}</Table>
          )}</CardBody>
        </Card>
        <Card>
          <CardHeader title="Expiring within 90 days" description="Batches expiring in under 30 days are no longer sold online" action={<Link href={`${base}/inventory`} className="text-sm font-medium text-orange-600 hover:underline">Inventory</Link>} />
          <CardBody className="p-0">{!d.expiring.length ? <div className="p-6"><EmptyState icon={<AlertTriangle className="h-8 w-8" />} title="No batches expiring soon" /></div> : (
            <Table head={['Medicine', 'Batch', 'Expires', 'Qty']}>{d.expiring.map((e) => <tr key={e.batchId}><Td>{e.name}</Td><Td className="font-mono text-xs">{e.batchNo}</Td><Td>{fmtDate(e.expiresOn)} {e.unsellable && <Badge tone="danger">Not sellable</Badge>}</Td><Td>{e.qty}</Td></tr>)}</Table>
          )}</CardBody>
        </Card>
      </div>
      <p className="text-xs text-slate-500">HNW pays out each order’s amount, less its commission and GST on the commission, after the member receives it. Payments run in test mode.{d.org.isDemo ? ' This is a sample pharmacy.' : ''}</p>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { AlarmClock, CalendarDays, Droplet, FlaskConical, Inbox, Megaphone, ShieldAlert, Syringe } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Stat } from '@hnw/ui';
import { BLOOD_COMPONENTS, CREDENTIAL_LABELS, type BloodComponent } from '@hnw/validation';
import { ago } from '@/lib/format';
import { useBbOverview } from '@/lib/blood';
import { StockGrid, useBb } from '@/components/blood-ui';
import { IMG, WelcomeBanner, GlassStat } from '@/components/visuals';
import { LinkButton } from '@/components/link-button';

export default function Overview() {
  const { org } = useBb();
  const q = useBbOverview(org.id);
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const o = q.data!;
  const t = o.totals;
  const lic = (xs: string[]) => xs.map((x) => CREDENTIAL_LABELS[x as keyof typeof CREDENTIAL_LABELS] ?? x).join(', ');
  return (
    <div className="space-y-6">
      <WelcomeBanner image={IMG.donorCheck} eyebrow="Blood centre" title={o.org.name} description={`Stock last updated ${o.stockUpdatedAt ? ago(o.stockUpdatedAt) : 'never'}. Units appear to the public only once tests clear.`}
        actions={<><LinkButton href="/portal/blood-bank/requests" variant="accent">Open requests</LinkButton><LinkButton href="/portal/blood-bank/calendar" variant="secondary">Today’s donors</LinkButton></>}
        aside={<div className="grid grid-cols-2 gap-2"><GlassStat value={t.available} label="Units available" /><GlassStat value={t.openRequests} label="Open requests" /></div>} />
      {!o.licences.ok && <Notice tone="danger" title="Licence problem — you are hidden from search">{[o.licences.missing.length && `Missing: ${lic(o.licences.missing)}.`, o.licences.expired.length && `Expired: ${lic(o.licences.expired)}.`, o.licences.pending.length && `Awaiting HNW check: ${lic(o.licences.pending)}.`].filter(Boolean).join(' ')} <Link href="/portal/blood-bank/licensing" className="font-semibold underline">Fix in Licensing</Link></Notice>}
      {o.licences.ok && o.licences.expiringSoon.length > 0 && <Notice tone="warning" title="Licence expiring soon">{lic(o.licences.expiringSoon)} — renew it before it lapses or your centre will be hidden. <Link href="/portal/blood-bank/licensing" className="font-semibold underline">Licensing</Link></Notice>}
      {t.urgentNew > 0 && <Notice tone="danger" title={`${t.urgentNew} urgent request${t.urgentNew === 1 ? '' : 's'} waiting`}><Link href="/portal/blood-bank/requests" className="font-semibold underline">Review now</Link></Notice>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/portal/blood-bank/requests"><Stat label="Open requests" value={t.openRequests} hint={`${t.urgentNew} urgent, new`} accent={t.urgentNew ? 'red' : 'navy'} icon={<Inbox className="h-5 w-5" />} /></Link>
        <Link href="/portal/blood-bank/blood-type-and-expiry"><Stat label="Expiring in 3 days" value={t.expiring3d} hint="Issue these first" accent={t.expiring3d ? 'orange' : 'navy'} icon={<AlarmClock className="h-5 w-5" />} /></Link>
        <Link href="/portal/blood-bank/testing-records"><Stat label="Awaiting tests" value={t.pendingTests} hint={`${t.quarantine} units in quarantine`} accent="gold" icon={<FlaskConical className="h-5 w-5" />} /></Link>
        <Link href="/portal/blood-bank/calendar"><Stat label="Donors today" value={t.todayAppointments} hint="Booked appointments" accent="green" icon={<CalendarDays className="h-5 w-5" />} /></Link>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <Card><CardHeader title="Available stock" description="Tested, unexpired, unreserved units by group and component" action={<Link href="/portal/blood-bank/inventory" className="text-sm font-semibold text-orange-600 hover:underline">Inventory</Link>} />
          <CardBody><StockGrid stock={o.stock} components={BLOOD_COMPONENTS as unknown as BloodComponent[]} /></CardBody></Card>
        <div className="grid content-start gap-4 self-start sm:grid-cols-3 xl:grid-cols-1">
          <div><Stat label="Donations, last 30 days" value={t.donations30} accent="red" icon={<Syringe className="h-5 w-5" />} /></div>
          <div><Stat label="Requests issued, last 30 days" value={t.issued30} accent="navy" icon={<Droplet className="h-5 w-5" />} /></div>
          <Link href="/portal/blood-bank/blood-drives" className="block"><Stat label="Upcoming drives" value={t.upcomingDrives} accent="orange" icon={<Megaphone className="h-5 w-5" />} /></Link>
          {o.org.verificationStatus !== 'VERIFIED' && <Notice tone="warning" title="Not live yet" className="sm:col-span-3 xl:col-span-1"><ShieldAlert className="mr-1 inline h-4 w-4" />HNW is still verifying this centre.</Notice>}
        </div>
      </div>
    </div>
  );
}

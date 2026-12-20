'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BedDouble, CalendarClock, FileCheck2, Gavel, IndianRupee, Inbox, LayoutGrid, Send } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Input, LoadingBlock, Stat, Table, Td } from '@hnw/ui';
import { GlassStat, IMG, ORG_IMAGE, WelcomeBanner } from '@/components/visuals';
import { CREDENTIAL_LABELS, type CredentialType } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, fmtDate, fmtDateTime, formatINR, humanize } from '@/lib/format';
import { BookingStatusBadge, UrgencyBadge } from '@/components/status';
import { EmergencyNotice } from '@/components/notices';
import { LinkButton } from '@/components/link-button';
import { useOrg } from './org-context';

interface Dash {
  kpis: { pendingRequests: number; emergencyRequests: number; awaitingAdmission: number; upcomingCount: number; monthRevenuePaise: number; outgoingOpen: number; openDisputes: number; pendingCredentials: number };
  listingsByStatus: Record<string, number>;
  upcoming: Array<{ id: string; code: string; startsAt: string; endsAt: string; status: string; resource: { title: string }; requesterOrg: { displayName: string } | null }>;
  recent: Array<{ id: string; code: string; status: string; urgency: string; createdAt: string; requesterType: string; resource: { title: string; kind: string }; requesterOrg: { displayName: string } | null }>;
  expiringCredentials: Array<{ id: string; type: CredentialType; expiresAt: string; professional: { fullName: string } | null; resource: { title: string } | null }>;
  beds: Array<{ id: string; title: string; capacity: number; censusAvailable: number | null; censusUpdatedAt: string | null; attributes: { bedType?: string }; status: string }>;
  professionals: Record<string, number>;
  care: null | { opdToday: { booked: number; waiting: number; inConsultation: number; completed: number; noShow: number }; stays: { requested: number; planned: number; inHospital: number; billOpen: number; admittingSoon: number } };
}

function BedRow({ b, orgId, canOperate }: { b: Dash['beds'][number]; orgId: string; canOperate: boolean }) {
  const qc = useQueryClient();
  const [v, setV] = useState(String(b.censusAvailable ?? ''));
  const m = useMutation({ mutationFn: () => api(`/orgs/${orgId}/resources/${b.id}/census`, { method: 'POST', body: { availableUnits: Number(v) } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['dash', orgId] }) });
  const stale = !b.censusUpdatedAt || Date.now() - new Date(b.censusUpdatedAt).getTime() > 2 * 3_600_000;
  return (
    <tr>
      <Td><Link href={`/partner/${orgId}/listings/${b.id}`} className="font-medium text-navy underline">{b.title}</Link><p className="text-xs text-slate-500">{humanize(b.attributes.bedType ?? '')}</p></Td>
      <Td>{b.capacity}</Td>
      <Td><span className={stale ? 'text-warning' : ''}>{b.censusAvailable ?? '—'}</span><p className="text-xs text-slate-500">{b.censusUpdatedAt ? ago(b.censusUpdatedAt) : 'never reported'}{stale && ' · stale'}</p></Td>
      <Td>
        {canOperate && (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
            <Input aria-label={`Vacant beds for ${b.title}`} type="number" min={0} max={b.capacity} value={v} onChange={(e) => setV(e.target.value)} className="w-20" />
            <Button size="sm" variant="secondary" loading={m.isPending}>Update</Button>
          </form>
        )}
        {m.error && <p className="text-xs text-danger">{(m.error as Error).message}</p>}
      </Td>
    </tr>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Dashboard() {
  const { org } = useOrg();
  const router = useRouter();
  const home = org.type === 'PHARMACY' ? 'pharmacy' : org.type === 'SELLER' ? 'seller' : null;
  const corporate = org.type === 'CORPORATE';
  const blood = org.type === 'BLOOD_BANK';
  const school = org.type === 'SCHOOL';
  const fin = org.type === 'FINANCIAL_PARTNER';
  const kiosk = org.type === 'KIOSK_OPERATOR';
  useEffect(() => {
    if (corporate) { localStorage.setItem('hnw-corp-org', org.id); router.replace('/portal/corporate/dashboard'); }
    else if (blood) { localStorage.setItem('hnw-bb-org', org.id); router.replace('/portal/blood-bank/overview'); }
    else if (fin) { localStorage.setItem('hnw-fin-org', org.id); router.replace('/portal/finance-partner/overview'); }
    else if (kiosk) { localStorage.setItem('hnw-kiosk-org', org.id); router.replace('/portal/kiosk/operator-overview'); }
    else if (school) { localStorage.setItem('hnw-school-org', org.id); router.replace('/portal/school/overview'); }
    else if (home) router.replace(`/partner/${org.id}/${home}`);
  }, [home, corporate, blood, school, fin, kiosk, org.id, router]);
  if (home || corporate || blood || school || fin || kiosk) return <LoadingBlock rows={6} />;
  return <MarketplaceDashboard />;
}

function MarketplaceDashboard() {
  const { org, canOperate } = useOrg();
  const q = useQuery({ queryKey: ['dash', org.id], queryFn: () => api<Dash>(`/orgs/${org.id}/dashboard`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const k = d.kpis;
  const base = `/partner/${org.id}`;
  return (
    <div className="space-y-6">
      <WelcomeBanner
        image={ORG_IMAGE[org.type] ?? IMG.hospital}
        eyebrow={`${humanize(org.type)} · ${org.city}, ${org.state}`}
        title={org.displayName}
        description={`${greeting()} — here is what needs your attention today.`}
        actions={<>
          <LinkButton href={`${base}/listings/new`} variant="accent">New listing</LinkButton>
          <Link href={`${base}/requests`} className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium text-white ring-1 ring-white/25 transition hover:bg-white/20">Review requests</Link>
        </>}
        aside={<div className="grid grid-cols-3 gap-2 lg:min-w-[340px]">
          <GlassStat label="To review" value={k.pendingRequests} />
          <GlassStat label="Next 7 days" value={k.upcomingCount} />
          <GlassStat label="Live listings" value={d.listingsByStatus.ACTIVE ?? 0} />
        </div>}
      />
      {k.emergencyRequests > 0 && (
        <Card className="flex items-center gap-3 bg-red-50 p-4 ring-red-200">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-100"><AlertTriangle className="h-5 w-5 text-danger" /></span>
          <p className="text-sm text-red-900"><strong>{k.emergencyRequests} emergency request(s)</strong> awaiting your decision. <Link className="underline" href={`${base}/requests`}>Review now</Link></p>
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={<Inbox />} label="Requests to review" value={k.pendingRequests} tone={k.pendingRequests ? 'alert' : 'default'} />
        {org.type === 'HOSPITAL' && <Stat icon={<BedDouble />} label="Admissions to confirm" value={k.awaitingAdmission} tone={k.awaitingAdmission ? 'alert' : 'default'} hint="Bed must be re-verified" />}
        <Stat icon={<CalendarClock />} accent="navy" label="Upcoming (7 days)" value={k.upcomingCount} />
        <Stat icon={<IndianRupee />} accent="green" label="Revenue this month" value={formatINR(k.monthRevenuePaise)} hint="Completed engagements" />
        <Stat icon={<Gavel />} accent={k.openDisputes ? 'red' : 'navy'} label="Open disputes" value={k.openDisputes} />
        <Stat icon={<FileCheck2 />} accent="gold" label="Documents awaiting HNW" value={k.pendingCredentials} />
        {(org.type === 'HOSPITAL' || org.type === 'DIAGNOSTIC_LAB') && <Stat icon={<Send />} label="Open B2B requests you made" value={k.outgoingOpen} />}
        <Stat icon={<LayoutGrid />} accent="gold" label="Live listings" value={d.listingsByStatus.ACTIVE ?? 0} hint={Object.entries(d.listingsByStatus).filter(([s]) => s !== 'ACTIVE').map(([s, n]) => `${n} ${humanize(s).toLowerCase()}`).join(' · ') || undefined} />
      </div>

      {d.care && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="OPD today" action={<Link className="text-sm text-orange-600 underline" href={`${base}/opd`}>Open queue</Link>} />
            <CardBody className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Booked" value={d.care.opdToday.booked} />
              <Stat label="Waiting" value={d.care.opdToday.waiting} tone={d.care.opdToday.waiting ? 'alert' : 'default'} />
              <Stat label="With doctor" value={d.care.opdToday.inConsultation} />
              <Stat label="Seen" value={d.care.opdToday.completed} hint={d.care.opdToday.noShow ? `${d.care.opdToday.noShow} no-show` : undefined} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Inpatients" action={<Link className="text-sm text-orange-600 underline" href={`${base}/admissions`}>Admissions desk</Link>} />
            <CardBody className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="New requests" value={d.care.stays.requested} tone={d.care.stays.requested ? 'alert' : 'default'} />
              <Stat label="Planned" value={d.care.stays.planned} hint={d.care.stays.admittingSoon ? `${d.care.stays.admittingSoon} in next 48 h` : undefined} />
              <Stat label="In hospital" value={d.care.stays.inHospital} />
              <Stat label="Bill open" value={d.care.stays.billOpen} />
            </CardBody>
          </Card>
        </div>
      )}

      {org.type === 'HOSPITAL' && (
        <Card>
          <CardHeader title="Bed census" description="Report vacant beds as they change. Requesters see the figure and its age; every admission still needs your verification before it is confirmed." />
          <CardBody className="space-y-3">
            <EmergencyNotice compact />
            {d.beds.length === 0 ? <p className="text-sm text-slate-500">No bed pools listed yet.</p> : (
              <Table head={['Bed pool', 'Total', 'Reported vacant', 'Update']}>{d.beds.map((b) => <BedRow key={b.id} b={b} orgId={org.id} canOperate={canOperate} />)}</Table>
            )}
          </CardBody>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Latest requests" action={<Link href={`${base}/requests`} className="text-sm text-navy underline">All</Link>} />
          <CardBody>
            {d.recent.length === 0 ? <EmptyState title="No requests yet" description="Requests from hospitals and members appear here in real time." /> : (
              <ul className="divide-y divide-navy-50">
                {d.recent.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0"><Link href={`${base}/bookings/${b.id}`} className="font-medium text-navy hover:underline">{b.resource.title}</Link><p className="truncate text-xs text-slate-500">{b.code} · {b.requesterOrg?.displayName ?? 'HNW member'} · {ago(b.createdAt)}</p></div>
                    <div className="flex shrink-0 gap-1"><UrgencyBadge urgency={b.urgency} /><BookingStatusBadge status={b.status} /></div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Next 7 days" />
          <CardBody>
            {d.upcoming.length === 0 ? <p className="text-sm text-slate-500">Nothing scheduled.</p> : (
              <ul className="divide-y divide-navy-50">{d.upcoming.map((b) => <li key={b.id} className="flex justify-between gap-3 py-2.5 text-sm"><Link href={`${base}/bookings/${b.id}`} className="text-navy hover:underline">{b.resource.title}<span className="block text-xs text-slate-500">{b.requesterOrg?.displayName ?? 'HNW member'}</span></Link><span className="text-right text-xs">{fmtDateTime(b.startsAt)}<br /><BookingStatusBadge status={b.status} /></span></li>)}</ul>
            )}
          </CardBody>
        </Card>
      </div>

      {d.expiringCredentials.length > 0 && (
        <Card>
          <CardHeader title="Licences expiring within 30 days" description="Expired documents automatically block new approvals." />
          <CardBody><ul className="space-y-1 text-sm">{d.expiringCredentials.map((c) => <li key={c.id}>{CREDENTIAL_LABELS[c.type]} {c.professional && `— ${c.professional.fullName}`}{c.resource && `— ${c.resource.title}`} <span className="text-warning">expires {fmtDate(c.expiresAt)}</span></li>)}</ul></CardBody>
        </Card>
      )}
      {Object.keys(d.professionals).length > 0 && <p className="text-sm text-slate-600">Professionals: {Object.entries(d.professionals).map(([s, n]) => `${n} ${humanize(s).toLowerCase()}`).join(', ')}. <Link href={`${base}/professionals`} className="underline">Manage</Link></p>}
    </div>
  );
}

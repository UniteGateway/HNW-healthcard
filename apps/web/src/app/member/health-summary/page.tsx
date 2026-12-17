'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, FileText, FolderLock, Pill, Share2, Stethoscope } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, Stat } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, humanize } from '@/lib/format';
import { MemberPage } from '@/components/member-ui';

interface Health {
  note: string;
  upcoming: Array<{ kind: string; title: string; at: string; href: string }>;
  followUps: Array<{ kind: string; due: string; with: string; href: string }>;
  latestReports: Array<{ id: string; code: string; lab: string; tests: string[]; releasedAt: string; href: string }>;
  prescriptions: Array<{ id: string; code: string; doctor: string; issuedAt: string; validUntil: string; items: number; href: string }>;
  records: { total: number; byKind: Record<string, number> };
  activeShares: number;
  consultations: { total: number; completed: number };
}
const KIND_TONE: Record<string, 'info' | 'success' | 'warning'> = { OPD: 'info', TELE: 'success', LAB: 'warning' };

function Inner() {
  const q = useQuery({ queryKey: ['health-summary'], queryFn: () => api<Health>('/member/health-summary') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const h = q.data!;
  const now = Date.now();
  return (
    <div className="space-y-6">
      <Notice tone="info">{h.note}</Notice>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Upcoming visits" value={h.upcoming.length} icon={<CalendarClock className="h-5 w-5" />} />
        <Stat label="Consultations" value={`${h.consultations.completed}/${h.consultations.total}`} hint="completed / total" icon={<Stethoscope className="h-5 w-5" />} />
        <Stat label="Records in vault" value={h.records.total} icon={<FolderLock className="h-5 w-5" />} />
        <Stat label="Active shares" value={h.activeShares} hint="doctors who can see records" icon={<Share2 className="h-5 w-5" />} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Coming up" />
          <CardBody>
            {!h.upcoming.length ? <EmptyState icon={<CalendarClock />} title="Nothing booked" description="Book an OPD visit, a video consultation or a lab test." /> : (
              <ul className="divide-y divide-navy-50">{h.upcoming.map((u, i) => (
                <li key={i}><Link href={u.href} className="flex items-center justify-between gap-3 py-3 hover:text-orange"><span className="text-sm"><Badge tone={KIND_TONE[u.kind]}>{u.kind}</Badge> <span className="ml-1 font-medium text-navy">{u.title}</span></span><span className="shrink-0 text-xs text-slate-500">{fmtDateTime(u.at)}</span></Link></li>
              ))}</ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Follow-ups your doctors asked for" />
          <CardBody>
            {!h.followUps.length ? <p className="text-sm text-slate-500">No follow-ups due.</p> : (
              <ul className="space-y-2">{h.followUps.map((f, i) => {
                const overdue = new Date(f.due).getTime() < now;
                return <li key={i} className="flex items-center justify-between rounded-xl bg-soft p-3 text-sm"><span>With <strong className="text-navy">{f.with}</strong> <span className="text-slate-500">({f.kind === 'TELE' ? 'video' : 'OPD'})</span></span><span className="flex items-center gap-2">{overdue && <Badge tone="danger">Overdue</Badge>}<span className="text-xs text-slate-500">by {fmtDate(f.due)}</span><Link href={f.href} className="font-semibold text-orange">Book</Link></span></li>;
              })}</ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Latest lab reports" />
          <CardBody>
            {!h.latestReports.length ? <p className="text-sm text-slate-500">No reports yet.</p> : (
              <ul className="divide-y divide-navy-50">{h.latestReports.map((r) => (
                <li key={r.id}><Link href={r.href} className="flex items-start gap-3 py-3 hover:text-orange"><FileText className="mt-0.5 h-4 w-4 text-slate-400" /><span className="min-w-0 flex-1 text-sm"><span className="font-medium text-navy">{r.tests.join(', ')}</span><span className="block text-xs text-slate-500">{r.lab} · {r.code}</span></span><span className="text-xs text-slate-500">{fmtDate(r.releasedAt)}</span></Link></li>
              ))}</ul>
            )}
            <p className="mt-3 text-xs text-slate-500">We show reports as your lab released them. Ask your doctor what results mean.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Valid prescriptions" />
          <CardBody>
            {!h.prescriptions.length ? <p className="text-sm text-slate-500">No valid prescriptions.</p> : (
              <ul className="space-y-2">{h.prescriptions.map((p) => (
                <li key={p.id}><Link href={p.href} className="flex items-center gap-3 rounded-xl bg-soft p-3 text-sm hover:text-orange"><Pill className="h-4 w-4 text-orange" /><span className="flex-1"><span className="font-medium text-navy">{p.code}</span> · {p.doctor} · {p.items} item{p.items === 1 ? '' : 's'}</span><span className="text-xs text-slate-500">valid to {fmtDate(p.validUntil)}</span></Link></li>
              ))}</ul>
            )}
            {Object.keys(h.records.byKind).length > 0 && <p className="mt-4 text-xs text-slate-500">Vault: {Object.entries(h.records.byKind).map(([k, n]) => `${n} ${humanize(k).toLowerCase()}`).join(' · ')} · <Link href="/diagnostics/records" className="font-semibold text-orange">Open vault</Link></p>}
            <p className="mt-2 text-xs text-slate-500">Had a check at an HNW health kiosk? <Link href="/kiosk-visits" className="font-semibold text-orange">See kiosk readings</Link></p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

export default function HealthSummaryPage() {
  return <MemberPage title="Health summary" description="Your visits, reports and prescriptions in one place.">{() => <Inner />}</MemberPage>;
}

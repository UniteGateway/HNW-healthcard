'use client';
import Link from 'next/link';
import { AlertTriangle, CalendarDays, Megaphone, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Stat } from '@hnw/ui';
import { CAMP_STATUS_LABEL, CREDENTIAL_LABELS, SCREENING_KIND_LABEL } from '@hnw/validation';
import { fmtDate } from '@/lib/format';
import { useSchool, type SchoolOverview } from '@/lib/bsquare';
import { useSchoolOrg } from '@/components/bsquare-ui';
import { LinkButton } from '@/components/link-button';
import { IMG, WelcomeBanner } from '@/components/visuals';

export default function SchoolOverviewPage() {
  const { org, canOperate } = useSchoolOrg();
  const q = useSchool<SchoolOverview>(org.id, 'overview');
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const pct = d.students.total ? Math.round((d.students.linked / d.students.total) * 100) : 0;
  return (
    <div className="space-y-6">
      <WelcomeBanner image={IMG.childPlay} eyebrow={`${d.org.city}${d.org.isDemo ? ' · sample school' : ''}`} title={d.org.name}
        description={d.profile ? `${d.profile.board} · principal ${d.profile.principalName} · safeguarding lead ${d.profile.safeguardingLeadName}` : 'Add your school profile to get started.'}
        actions={canOperate ? <><LinkButton href="/portal/school/student-enrollment" variant="accent">Add students</LinkButton><LinkButton href="/portal/school/camp-scheduling" variant="secondary">Plan a health camp</LinkButton></> : null} />
      {d.org.verificationStatus !== 'VERIFIED' && <Notice tone="warning" title="Verification pending">You can look around, but inviting families, camps and notices open once HNW verifies your recognition details.</Notice>}
      {!d.credentials.ok && <Notice tone="warning" title="Recognition details needed">{[...d.credentials.missing, ...d.credentials.expired].map((c) => CREDENTIAL_LABELS[c as keyof typeof CREDENTIAL_LABELS] ?? c).join(', ')} — <Link href={`/partner/${org.id}/verification`} className="underline">add or renew</Link>.</Notice>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Students on roll" value={d.students.total - d.students.withdrawn} icon={<Users className="h-5 w-5" />} accent="navy" />
        <Stat label="Linked by parents" value={`${d.students.linked} (${pct}%)`} hint={`${d.students.invited} waiting · ${d.students.declined} declined`} icon={<ShieldCheck className="h-5 w-5" />} accent="green" />
        <Stat label="Screening consent" value={d.screeningConsented} hint="Parents who agreed to camp checks" icon={<CalendarDays className="h-5 w-5" />} accent="gold" />
        <Stat label="Open concerns" value={d.openConcerns} icon={<ShieldAlert className="h-5 w-5" />} accent={d.openConcerns ? 'red' : 'navy'} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title="Upcoming health camps" action={<Link href="/portal/school/camp-scheduling" className="text-sm font-semibold text-orange-600 hover:underline">All camps</Link>} />
          <CardBody>
            {d.upcomingCamps.length ? <ul className="divide-y divide-navy-50">{d.upcomingCamps.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span><span className="font-medium text-navy">{c.title}</span><span className="block text-slate-500">{fmtDate(c.date)} · {c.provider} · {c.kinds.map((k) => SCREENING_KIND_LABEL[k]).join(', ')}</span></span>
                <Badge tone={c.status === 'CONFIRMED' ? 'success' : 'warning'}>{CAMP_STATUS_LABEL[c.status as keyof typeof CAMP_STATUS_LABEL]}</Badge>
              </li>
            ))}</ul> : <p className="text-sm text-slate-500">No camps planned.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Quick links" />
          <CardBody className="space-y-2 text-sm">
            <Link className="flex items-center gap-2 rounded-xl p-2 hover:bg-navy-50" href="/portal/school/parental-consent"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Consent by class</Link>
            <Link className="flex items-center gap-2 rounded-xl p-2 hover:bg-navy-50" href="/portal/school/expert-coordination"><Megaphone className="h-4 w-4 text-orange" /> Notices to parents ({d.notices})</Link>
            <Link className="flex items-center gap-2 rounded-xl p-2 hover:bg-navy-50" href="/portal/school/safeguarding"><AlertTriangle className="h-4 w-4 text-rose-600" /> Report a safeguarding concern</Link>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

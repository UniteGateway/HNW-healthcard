'use client';
import Link from 'next/link';
import { Activity, ArrowRight, BedDouble, CalendarDays, ClipboardCheck, Monitor, Ruler, School, Stethoscope } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, LoadingBlock, Stat } from '@hnw/ui';
import { AGE_BAND_LABEL, CHILD_CONSENT_INFO, SCREENING_KIND_LABEL, ageLabel, type ChildConsentPurpose } from '@hnw/validation';
import { fmtDate } from '@/lib/format';
import { useChild, type ChildView } from '@/lib/bsquare';
import { Avatar, BsqPage, ChildSafety, OutcomeBadge } from '@/components/bsquare-ui';
import { IMG, WelcomeBanner } from '@/components/visuals';

const FEEDBACK_TEXT = { WITHIN: 'Within guidance', BELOW: 'Below guidance', ABOVE: 'Above guidance' } as const;

function Dashboard({ child }: { child: ChildView }) {
  const q = useChild(child.id);
  if (q.isLoading || !q.data) return <LoadingBlock rows={5} />;
  const d = q.data;
  const g = d.latestGrowth;
  const w = d.wellness.latest;
  const link = (p: string) => `${p}?child=${child.id}`;
  return (
    <div className="space-y-6">
      <WelcomeBanner image={IMG.kidsSmiling} eyebrow={AGE_BAND_LABEL[d.child.band]} title={<span className="flex items-center gap-3"><Avatar child={d.child} /> {d.child.name}</span>}
        description={`${ageLabel(d.child.ageMonths)} · Card ${d.child.cardNumber}${d.schools[0] ? ` · ${d.schools[0].school}, ${d.schools[0].classSection}` : ''}`}
        actions={<><Link href={link('/bsquare/growth-percentiles')} className="rounded-full bg-orange px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600">Add growth entry</Link><Link href={link('/bsquare/reports')} className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/25 hover:bg-white/20">View report</Link></>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Latest height" value={g?.heightCm ? `${g.heightCm} cm` : '—'} hint={g ? `${fmtDate(g.measuredOn)}${g.heightPercentile != null ? ` · ${g.heightPercentile}th percentile (by a professional)` : ''}` : 'No entries yet'} icon={<Ruler className="h-5 w-5" />} accent="navy" />
        <Stat label="Latest weight" value={g?.weightKg ? `${g.weightKg} kg` : '—'} hint={g?.bmi ? `BMI ${g.bmi}` : ' '} icon={<Activity className="h-5 w-5" />} accent="green" />
        <Stat label="Screenings" value={d.screenings.length} hint="Released by professionals" icon={<Stethoscope className="h-5 w-5" />} accent="gold" />
        <Stat label="Wellness days logged" value={d.wellness.days} hint="Last 7 days" icon={<CalendarDays className="h-5 w-5" />} accent="orange" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent screenings" action={<Link href={link('/bsquare/pediatric-screening')} className="text-sm font-semibold text-orange-600 hover:underline">All</Link>} />
          <CardBody>
            {d.screenings.length ? <ul className="divide-y divide-navy-50">{d.screenings.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"><span><span className="font-medium text-navy">{SCREENING_KIND_LABEL[s.kind]}</span> <span className="text-slate-500">· {s.provider} · {fmtDate(s.releasedAt)}</span></span><OutcomeBadge outcome={s.outcome} /></li>
            ))}</ul> : <p className="text-sm text-slate-500">No screening results yet. They appear here after a school camp you consented to.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Upcoming school camps" action={<Link href="/bsquare/school-calendar" className="text-sm font-semibold text-orange-600 hover:underline">Calendar</Link>} />
          <CardBody>
            {d.upcomingCamps.length ? <ul className="space-y-2">{d.upcomingCamps.map((c) => (
              <li key={c.id} className="rounded-2xl bg-sky-50 p-3 text-sm"><p className="font-medium text-navy">{c.title}</p><p className="text-slate-600">{fmtDate(c.date)} · {c.kinds.map((k) => SCREENING_KIND_LABEL[k]).join(', ')} · {c.provider}</p>{!c.consented && <p className="mt-1 text-xs text-amber-800">Your child won’t be screened: screening consent is not given. <Link href={link('/bsquare/parental-consent')} className="underline">Review</Link></p>}</li>
            ))}</ul> : <p className="text-sm text-slate-500">{d.schools.length ? 'No camps scheduled.' : <>No school linked. <Link href="/bsquare/school-communications#invites" className="font-semibold text-orange-600 hover:underline">Link a school</Link></>}</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Today’s wellness" action={<Link href={link('/bsquare/wellness-plan')} className="text-sm font-semibold text-orange-600 hover:underline">Wellness plan</Link>} />
          <CardBody className="grid gap-3 sm:grid-cols-3">
            {[
              { icon: BedDouble, label: 'Sleep', value: w?.sleepHours != null ? `${w.sleepHours} h` : '—', fb: w?.feedback.sleep, guide: `${d.wellness.guide.sleep[0]}–${d.wellness.guide.sleep[1]} h` },
              { icon: Activity, label: 'Active play', value: w?.activeMinutes != null ? `${w.activeMinutes} min` : '—', fb: w?.feedback.active, guide: `${d.wellness.guide.activeMinutes}+ min` },
              { icon: Monitor, label: 'Screen time', value: w?.screenMinutes != null ? `${w.screenMinutes} min` : '—', fb: w?.feedback.screen, guide: d.wellness.guide.screenMaxMinutes != null ? `up to ${d.wellness.guide.screenMaxMinutes} min` : '—' },
            ].map((x) => (
              <div key={x.label} className="rounded-2xl bg-soft p-3">
                <p className="flex items-center gap-1.5 text-xs text-slate-500"><x.icon className="h-3.5 w-3.5" /> {x.label}</p>
                <p className="mt-1 text-lg font-semibold text-navy">{x.value}</p>
                <p className="text-[11px] text-slate-500">Guide: {x.guide}</p>
                {x.fb && <Badge tone={x.fb === 'WITHIN' ? 'success' : 'warning'} className="mt-1">{FEEDBACK_TEXT[x.fb]}</Badge>}
              </div>
            ))}
            {w && <p className="text-xs text-slate-500 sm:col-span-3">From {fmtDate(w.loggedOn)}. Guidance is general public advice, not a judgement on your child.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Milestones and consent" />
          <CardBody className="space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
              <div>{d.checklist ? <><p className="font-medium text-navy">Last checklist {fmtDate(d.checklist.completedAt)}</p><p className="text-slate-600">{d.checklist.discuss.length ? `${d.checklist.discuss.length} item${d.checklist.discuss.length > 1 ? 's' : ''} to mention at the next check-up.` : 'Nothing marked to discuss.'}</p></> : <p className="text-slate-600">No milestone checklist yet.</p>}
                <Link href={link('/bsquare/developmental-assessment')} className="mt-1 inline-flex items-center gap-1 font-semibold text-orange-600 hover:underline">Open milestones <ArrowRight className="h-3.5 w-3.5" /></Link></div>
            </div>
            <div className="flex flex-wrap gap-1.5">{(Object.keys(d.consentInfo) as ChildConsentPurpose[]).map((p) => <Badge key={p} tone={d.consentInfo[p].active ? 'success' : 'neutral'}>{CHILD_CONSENT_INFO[p].label}</Badge>)}</div>
            <p className="flex items-center gap-2 text-slate-600"><School className="h-4 w-4" /> {d.schools.length ? d.schools.map((s) => `${s.school} (${s.classSection})`).join(', ') : 'No school linked'}</p>
          </CardBody>
        </Card>
      </div>
      <ChildSafety />
    </div>
  );
}

export default function HealthDashboard() {
  return <BsqPage title="Health dashboard" description="Everything for one child at a glance.">{(c) => c && <Dashboard child={c} />}</BsqPage>;
}

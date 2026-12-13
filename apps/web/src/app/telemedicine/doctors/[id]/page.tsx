'use client';
import Link from 'next/link';
import { Suspense, use, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BadgeCheck, CalendarClock, Clock3, Gift, Languages, ShieldAlert, Star } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea, cn } from '@hnw/ui';
import { redFlagMatch } from '@hnw/validation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { fmtDate, fmtDateTime, formatINR, fromLocalInput, toLocalInput } from '@/lib/format';
import { MODE_LABEL, useMyConsults, useTeleBenefit, type ConsultKind, type ConsultMode, type TeleDoctorProfile } from '@/lib/tele';
import { Avatar, ModeIcon, Stars, StatusPill, TeleUrgentNotice } from '@/components/tele-ui';
import { useRealtime } from '@/lib/realtime';
import { SaveButton } from '@/components/member-ui';

function RequestForm({ d }: { d: TeleDoctorProfile }) {
  const me = useMe().data;
  const sp = useSearchParams();
  const router = useRouter();
  const followUpOf = sp.get('followUpOf');
  const wanted = sp.get('kind') as ConsultKind | null;
  const benefit = useTeleBenefit(!!me);
  const mine = useMyConsults(!!me);
  const online = d.status === 'ONLINE' || d.status === 'BUSY';
  const prev = followUpOf ? mine.data?.find((c) => c.id === followUpOf) : undefined;
  const kinds: Array<{ v: ConsultKind; label: string }> = followUpOf
    ? [{ v: 'FOLLOW_UP', label: 'Free follow-up' }]
    : [...(online ? [{ v: 'INSTANT' as const, label: 'Consult now' }] : []), { v: 'SCHEDULED', label: 'Book a time' }, ...(d.acceptsSecondOpinion ? [{ v: 'SECOND_OPINION' as const, label: 'Second opinion (written)' }] : [])];
  const [kind, setKind] = useState<ConsultKind>(wanted && kinds.some((k) => k.v === wanted) ? wanted : kinds[0].v);
  const modes = kind === 'SECOND_OPINION' ? (['CHAT'] as ConsultMode[]) : d.modes;
  const [mode, setMode] = useState<ConsultMode>(modes[0]);
  const effMode = modes.includes(mode) ? mode : modes[0];
  const defaultTime = useMemo(() => {
    const t = new Date(Date.now() + 60 * 60_000);
    t.setMinutes(Math.ceil(t.getMinutes() / 15) * 15, 0, 0);
    return toLocalInput(d.nextOnlineAt && new Date(d.nextOnlineAt) > t ? new Date(d.nextOnlineAt) : t);
  }, [d.nextOnlineAt]);
  const [when, setWhen] = useState(defaultTime);
  const [followUpNow, setFollowUpNow] = useState(online);
  const [name, setName] = useState(me?.name.replace(/\s*\(Sample\)/, '') ?? '');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('');
  const [guardian, setGuardian] = useState('');
  const [complaint, setComplaint] = useState('');
  const [notEmergency, setNotEmergency] = useState(false);
  const [consent, setConsent] = useState(false);
  const covered = !!benefit.data?.eligible && benefit.data.orgIds.includes(d.org.id) && kind !== 'FOLLOW_UP';
  const [useBenefit, setUseBenefit] = useState(true);
  const [key] = useState(() => `tc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const flag = redFlagMatch(complaint);
  const minor = age !== '' && Number(age) < 18;
  const scheduled = kind === 'SCHEDULED' || (kind === 'FOLLOW_UP' && !followUpNow);
  const fee = kind === 'FOLLOW_UP' || (covered && useBenefit) ? 0 : d.feePaise;
  const submit = useMutation({
    mutationFn: () =>
      api<{ id: string }>('/tele/consults', {
        body: {
          providerId: d.id, kind, mode: effMode, scheduledFor: scheduled ? fromLocalInput(when) : undefined, followUpOfId: followUpOf ?? undefined,
          patientName: name, patientAge: Number(age), patientSex: sex, guardianName: minor ? guardian : undefined, complaint, useBenefit: covered && useBenefit, notEmergency, consent, idempotencyKey: key,
        },
      }),
    onSuccess: (c) => router.push(`/telemedicine/consultations/${c.id}?new=1`),
  });
  if (!me) {
    return (
      <Card><CardBody className="space-y-3 text-center">
        <p className="text-sm text-slate-600">Sign in to consult {d.name}.</p>
        <Link href={`/login?next=${encodeURIComponent(`/telemedicine/doctors/${d.id}`)}`} className="inline-flex rounded-full bg-orange px-5 py-2.5 text-sm font-semibold text-white">Sign in to continue</Link>
      </CardBody></Card>
    );
  }
  if (followUpOf && prev && (!prev.followUp?.open || prev.followUp.booked)) return <Notice tone="info">{prev.followUp?.booked ? 'You have already booked the follow-up for this consultation.' : 'The free follow-up window for this consultation has closed. You can book a new consultation.'}</Notice>;
  const ready = name.trim().length >= 2 && age !== '' && sex && complaint.trim().length >= 5 && consent && (!minor || guardian.trim().length >= 2) && (!flag || notEmergency);
  return (
    <Card>
      <CardHeader title={kind === 'SECOND_OPINION' ? 'Request a second opinion' : kind === 'FOLLOW_UP' ? 'Book your free follow-up' : 'Start a consultation'} />
      <CardBody>
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
          {kinds.length > 1 && (
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-navy">Type</legend>
              <div className="flex flex-wrap gap-2">
                {kinds.map((k) => <button key={k.v} type="button" onClick={() => setKind(k.v)} aria-pressed={kind === k.v} className={cn('rounded-full px-4 py-2 text-sm font-medium ring-1 transition', kind === k.v ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-navy-100 hover:ring-navy-300')}>{k.label}</button>)}
              </div>
            </fieldset>
          )}
          {kind === 'FOLLOW_UP' && online && (
            <label className="flex items-center gap-2 text-sm text-navy"><input type="checkbox" checked={followUpNow} onChange={(e) => setFollowUpNow(e.target.checked)} /> Join the queue now (untick to pick a time)</label>
          )}
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-navy">How would you like to consult?</legend>
            <div className="grid grid-cols-3 gap-2">
              {modes.map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={effMode === m} className={cn('flex flex-col items-center gap-1 rounded-2xl px-3 py-3 text-sm font-medium ring-1 transition', effMode === m ? 'bg-orange-50 text-orange-700 ring-orange' : 'bg-white text-navy ring-navy-100 hover:ring-navy-300')}>
                  <ModeIcon mode={m} className="h-5 w-5" />{MODE_LABEL[m]}
                </button>
              ))}
            </div>
            {effMode !== 'VIDEO' && kind !== 'SECOND_OPINION' && <p className="mt-2 text-xs text-slate-500">Some medicines can only be prescribed after a video consultation.</p>}
          </fieldset>
          {scheduled && (
            <Field label="Preferred time (IST)" htmlFor="when" hint="At least 30 minutes from now, within 7 days." required>
              <Input id="when" type="datetime-local" value={when} min={toLocalInput(new Date(Date.now() + 30 * 60_000))} onChange={(e) => setWhen(e.target.value)} />
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_110px_140px]">
            <Field label="Patient name" htmlFor="pn" required><Input id="pn" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
            <Field label="Age" htmlFor="age" required><Input id="age" type="number" min={0} max={120} value={age} onChange={(e) => setAge(e.target.value)} /></Field>
            <Field label="Sex" htmlFor="sex" required><Select id="sex" value={sex} onChange={(e) => setSex(e.target.value)}><option value="">Select</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></Select></Field>
          </div>
          {minor && <Field label="Parent or guardian joining the call" htmlFor="g" hint="A parent or guardian must be present for anyone under 18." required><Input id="g" value={guardian} onChange={(e) => setGuardian(e.target.value)} maxLength={80} /></Field>}
          <Field label={kind === 'SECOND_OPINION' ? 'Your case and the question you want answered' : 'What is the problem?'} htmlFor="cc" hint="Shared only with this doctor. Encrypted at rest." required>
            <Textarea id="cc" rows={kind === 'SECOND_OPINION' ? 6 : 3} value={complaint} onChange={(e) => setComplaint(e.target.value)} maxLength={1000} />
          </Field>
          {flag && (
            <div className="rounded-2xl bg-red-50 p-4 text-sm text-red-900 ring-1 ring-red-200">
              <p className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-4 w-4" aria-hidden /> “{flag}” can be a sign of an emergency.</p>
              <p className="mt-1">If this is happening now, call <a href="tel:112" className="font-semibold underline">112</a> or <a href="tel:108" className="font-semibold underline">108</a> instead of waiting for a teleconsultation.</p>
              <label className="mt-2 flex items-start gap-2"><input type="checkbox" className="mt-1" checked={notEmergency} onChange={(e) => setNotEmergency(e.target.checked)} /> This is not an emergency happening now (for example, I want advice about something that has passed).</label>
            </div>
          )}
          {covered && (
            <label className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-sm ring-1 ring-amber-200">
              <input type="checkbox" className="mt-1" checked={useBenefit} onChange={(e) => setUseBenefit(e.target.checked)} />
              <span><span className="flex items-center gap-1.5 font-semibold text-navy"><Gift className="h-4 w-4 text-orange-600" aria-hidden /> Use my {benefit.data?.title?.toLowerCase()}</span><span className="text-slate-600">{benefit.data?.remaining ?? 'Unlimited'} left. Returned if you cancel before the doctor starts.</span></span>
            </label>
          )}
          <div className="rounded-2xl bg-soft px-4 py-3 text-sm">
            <p className="text-xs text-slate-500">Consultation fee</p>
            <p className="font-semibold text-navy">{fee === 0 ? <><s className="mr-1.5 font-normal text-slate-400">{formatINR(d.feePaise)}</s>{kind === 'FOLLOW_UP' ? 'Free follow-up' : 'Covered by your membership'}</> : `${formatINR(d.feePaise)}, paid now · refunded in full if the doctor does not take you`}</p>
          </div>
          <label className="flex items-start gap-2 text-sm text-navy">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I consent to a teleconsultation with {d.name}. I understand it is not for emergencies, the doctor may ask me to visit in person, and some medicines cannot be prescribed remotely.</span>
          </label>
          {submit.error && <Notice tone="danger">{(submit.error as Error).message}</Notice>}
          <Button type="submit" variant="accent" size="lg" loading={submit.isPending} disabled={!ready} className="w-full">
            {kind === 'INSTANT' || (kind === 'FOLLOW_UP' && !scheduled) ? 'Join the queue' : kind === 'SECOND_OPINION' ? 'Send my case' : 'Book this time'}{fee > 0 ? ` · Pay ${formatINR(fee)}` : ''}
          </Button>
          <p className="text-center text-xs text-slate-500">Payments run in test mode in this demo — no money is taken.</p>
        </form>
      </CardBody>
    </Card>
  );
}

function Profile({ id }: { id: string }) {
  useRealtime();
  const q = useQuery({ queryKey: ['tele', 'doctor', id], queryFn: () => api<TeleDoctorProfile>(`/tele/doctors/${id}`), refetchInterval: 15_000 });
  if (q.isLoading) return <div className="mx-auto max-w-6xl p-6"><LoadingBlock rows={8} /></div>;
  if (q.error) return <div className="mx-auto max-w-6xl p-6"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>;
  const d = q.data!;
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_440px]">
      <div className="space-y-6">
        <section className="relative isolate overflow-hidden rounded-3xl bg-navy-900 p-6 text-white shadow-card">
          <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-48 w-48 rounded-full bg-orange/25 blur-3xl" />
          <Link href="/telemedicine/available-doctors" className="text-xs text-white/60 hover:text-white">← All doctors</Link>
          <div className="mt-4 flex flex-wrap items-center gap-5">
            <Avatar name={d.name} status={d.status} size="lg" />
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 text-2xl font-bold">{d.name}<BadgeCheck className="h-5 w-5 text-emerald-400" aria-label="Verified" /></h1>
              <SaveButton kind="DOCTOR" refId={d.id} className="mt-2" />
              <p className="text-white/80">{d.specialtyLabel}{d.qualifications ? ` · ${d.qualifications}` : ''}</p>
              <p className="text-sm text-white/60">{d.yearsExperience} years · {d.org.displayName}, {d.org.city}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <StatusPill status={d.status} next={d.nextOnlineAt} className="bg-white" />
                {(d.status === 'ONLINE' || d.status === 'BUSY') && d.waitMinutes !== null && <span className="flex items-center gap-1 text-white/80"><Clock3 className="h-4 w-4" aria-hidden />{d.queue} waiting · ~{d.waitMinutes} min</span>}
                {d.ratingCount > 0 && <span className="flex items-center gap-1 text-white/80"><Star className="h-4 w-4 fill-gold text-gold" aria-hidden />{d.ratingAvg.toFixed(1)} · {d.ratingCount} ratings</span>}
              </div>
            </div>
          </div>
        </section>
        <Card>
          <CardHeader title="About" />
          <CardBody className="space-y-4 text-sm">
            {d.bio && <p className="text-slate-700">{d.bio}</p>}
            <dl className="grid gap-3 sm:grid-cols-2">
              <div><dt className="text-slate-500">Registration</dt><dd className="font-medium text-navy">Verified by HNW{d.council ? ` · ${d.council}` : ''}</dd></div>
              <div><dt className="text-slate-500">Consultation modes</dt><dd className="flex gap-2 font-medium text-navy">{d.modes.map((m) => <span key={m} className="inline-flex items-center gap-1"><ModeIcon mode={m} className="h-4 w-4" />{MODE_LABEL[m]}</span>)}</dd></div>
              <div><dt className="text-slate-500">Languages</dt><dd className="flex items-center gap-1 font-medium text-navy"><Languages className="h-4 w-4" aria-hidden />{d.languages.join(', ') || 'English'}</dd></div>
              <div><dt className="text-slate-500">Fee</dt><dd className="font-medium text-navy">{formatINR(d.feePaise)} per consultation</dd></div>
              <div><dt className="text-slate-500">Consultations on HNW</dt><dd className="font-medium text-navy">{d.completed}</dd></div>
              {d.acceptsSecondOpinion && <div><dt className="text-slate-500">Second opinions</dt><dd className="font-medium text-navy">Accepted (written review)</dd></div>}
            </dl>
            {d.status === 'SCHEDULED' && d.nextOnlineAt && <Notice tone="info"><CalendarClock className="mr-1 inline h-4 w-4" />Next online {fmtDateTime(d.nextOnlineAt)}. Book a time and the doctor will see you then.</Notice>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Patient feedback" />
          <CardBody>
            {d.reviews.length === 0 ? <p className="text-sm text-slate-500">No ratings yet.</p> : (
              <ul className="divide-y divide-navy-50">
                {d.reviews.map((r, i) => (
                  <li key={i} className="py-3 text-sm"><div className="flex items-center justify-between"><Stars value={r.rating} size="sm" /><span className="text-xs text-slate-400">{fmtDate(r.createdAt)}</span></div>{r.comment && <p className="mt-1 text-slate-700">{r.comment}</p>}</li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <TeleUrgentNotice />
        {d.isDemo && <Badge>Fictional sample doctor</Badge>}
      </div>
      <div className="lg:sticky lg:top-24 lg:self-start"><RequestForm d={d} /></div>
    </div>
  );
}

export default function DoctorProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><Profile id={id} /></Suspense>;
}

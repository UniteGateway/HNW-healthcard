'use client';
import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { UNIT_LABELS, type Quote, type ChecklistItemTemplate } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR, fromLocalInput, toLocalInput, humanize } from '@/lib/format';
import { RequireAuth, type Me } from '@/lib/session';
import { AvailabilityCalendar, type CalendarWindow } from '@/components/availability-calendar';
import type { PublicResource } from '@/components/resource-card';

type Detail = PublicResource & { eligibility: Record<'ORGANIZATION' | 'MEMBER', { eligible: boolean; reasons: string[]; notices: string[] }> };
interface QuoteRes { quote: Quote; eligibility: { eligible: boolean; reasons: string[]; notices: string[] }; capacity: { covered: boolean; blocked: boolean; free: number; capacity: number }; checklist: ChecklistItemTemplate[] }

function BookForm({ id, me }: { id: string; me: Me }) {
  const router = useRouter();
  const rq = useQuery({ queryKey: ['resource', id], queryFn: () => api<Detail>(`/marketplace/resources/${id}`) });
  const verifiedOrgs = me.organizations.filter((o) => o.verificationStatus === 'VERIFIED' && ['OWNER', 'ADMIN', 'STAFF'].includes(o.role));
  const [requester, setRequester] = useState<string>('');
  const [planId, setPlanId] = useState('');
  const start0 = useMemo(() => { const d = new Date(Date.now() + 26 * 3_600_000); d.setUTCMinutes(30, 0, 0); return d; }, []);
  const [startsAt, setStartsAt] = useState(toLocalInput(start0));
  const [endsAt, setEndsAt] = useState(toLocalInput(new Date(start0.getTime() + 3 * 3_600_000)));
  const [quantity, setQuantity] = useState(1);
  const [procedureCount, setProcedureCount] = useState(1);
  const [urgency, setUrgency] = useState<'ROUTINE' | 'URGENT' | 'EMERGENCY'>('ROUTINE');
  const [purpose, setPurpose] = useState('');
  const [patient, setPatient] = useState({ patientName: '', ageYears: '', sex: 'UNDISCLOSED', clinicalSummary: '', treatingDoctor: '', contactPhone: '' });
  const [ack, setAck] = useState(false);
  const r = rq.data;

  useEffect(() => {
    if (!r) return;
    if (!planId && r.pricing[0]) setPlanId(r.pricing[0].id);
    if (!requester) setRequester(r.eligibility.MEMBER.eligible ? 'MEMBER' : verifiedOrgs[0]?.id ?? 'MEMBER');
  }, [r, planId, requester, verifiedOrgs]);

  const requesterType = requester === 'MEMBER' ? 'MEMBER' : 'ORGANIZATION';
  const plan = r?.pricing.find((p) => p.id === planId);
  const needsPatient = requesterType === 'MEMBER' || r?.kind === 'BED_POOL';
  const quoteBody = r && plan && startsAt && endsAt ? {
    resourceId: id, pricingPlanId: plan.id, startsAt: fromLocalInput(startsAt).toISOString(), endsAt: fromLocalInput(endsAt).toISOString(),
    quantity, procedureCount: plan.unit === 'PROCEDURE' ? procedureCount : undefined, requesterType, requesterOrgId: requesterType === 'ORGANIZATION' ? requester : undefined, urgency,
  } : null;
  const qq = useQuery({
    queryKey: ['quote', quoteBody],
    queryFn: () => api<QuoteRes>('/marketplace/quote', { body: quoteBody }),
    enabled: !!quoteBody && fromLocalInput(endsAt) > fromLocalInput(startsAt),
    retry: false,
  });

  const submit = useMutation({
    mutationFn: () => api<{ id: string }>('/bookings', {
      body: {
        ...quoteBody,
        purpose,
        acknowledgedNotices: ack,
        patient: needsPatient ? { ...patient, ageYears: Number(patient.ageYears), treatingDoctor: patient.treatingDoctor || undefined } : undefined,
      },
    }),
    onSuccess: (b) => router.push(requesterType === 'MEMBER' ? `/marketplace/bookings/${b.id}` : `/partner/${requester}/bookings/${b.id}`),
  });

  if (rq.isLoading) return <LoadingBlock rows={5} />;
  if (rq.error) return <ErrorState error={rq.error} />;
  if (!r) return null;
  const pickWindow = (w: CalendarWindow) => {
    const s = new Date(w.startsAt) < new Date() ? start0 : new Date(w.startsAt);
    setStartsAt(toLocalInput(s));
    const dur = plan?.unit === 'DAY' ? 24 : plan?.unit === 'MONTH' ? 24 * 30 : Math.max(plan?.minUnits ?? 1, 2);
    setEndsAt(toLocalInput(new Date(Math.min(new Date(w.endsAt).getTime(), s.getTime() + dur * 3_600_000))));
  };
  const q = qq.data;
  const blocked = q && (!q.eligibility.eligible || !q.capacity.covered || q.capacity.blocked || q.capacity.free < quantity);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }} noValidate>
        <Card>
          <CardHeader title="Who is requesting?" />
          <CardBody className="space-y-3">
            <Field label="Request as" htmlFor="requester">
              <Select id="requester" value={requester} onChange={(e) => setRequester(e.target.value)}>
                <option value="MEMBER" disabled={!r.eligibility.MEMBER.eligible}>Myself / my family (HNW member){!r.eligibility.MEMBER.eligible ? ' — not eligible' : ''}</option>
                {verifiedOrgs.map((o) => <option key={o.id} value={o.id}>{o.displayName} (B2B)</option>)}
              </Select>
            </Field>
            {!r.eligibility.MEMBER.eligible && verifiedOrgs.length === 0 && (
              <Notice tone="warning">{r.eligibility.MEMBER.reasons.join(' ')} <Link href="/partner/register" className="underline">Register your organisation</Link> to request this listing.</Notice>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="When and how much" description="Pick an open window or enter times (IST)" />
          <CardBody className="space-y-4">
            <AvailabilityCalendar resourceId={id} onPick={pickWindow} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Pricing option" htmlFor="plan">
                <Select id="plan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
                  {r.pricing.map((p) => <option key={p.id} value={p.id}>{formatINR(p.ratePaise)} {UNIT_LABELS[p.unit]}{p.procedureName ? ` — ${p.procedureName}` : ''}</option>)}
                </Select>
              </Field>
              <Field label="Urgency" htmlFor="urgency" hint={urgency === 'EMERGENCY' ? 'Emergency requests are prioritised but never guaranteed.' : undefined}>
                <Select id="urgency" value={urgency} onChange={(e) => setUrgency(e.target.value as typeof urgency)}>
                  <option value="ROUTINE">Routine</option><option value="URGENT">Urgent</option><option value="EMERGENCY">Emergency</option>
                </Select>
              </Field>
              <Field label="Start" htmlFor="start" required><Input id="start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></Field>
              <Field label="End" htmlFor="end" required><Input id="end" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></Field>
              {r.capacity > 1 && <Field label={r.kind === 'BED_POOL' ? 'Beds' : 'Units'} htmlFor="qty"><Input id="qty" type="number" min={1} max={r.capacity} value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))} /></Field>}
              {plan?.unit === 'PROCEDURE' && <Field label="Number of procedures / tests" htmlFor="pc"><Input id="pc" type="number" min={1} value={procedureCount} onChange={(e) => setProcedureCount(Math.max(1, Number(e.target.value)))} /></Field>}
            </div>
            <Field label="Purpose" htmlFor="purpose" hint="Describe the engagement. Do not include patient names here." required>
              <Textarea id="purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder={r.kind === 'OT_SUITE' ? 'e.g. Elective arthroscopy list for visiting orthopaedic team' : 'e.g. Planned admission advised by treating physician'} />
            </Field>
          </CardBody>
        </Card>
        {needsPatient && (
          <Card>
            <CardHeader title="Patient details" description="Encrypted and shared only with this provider. Required for admission and home-care requests." />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Patient name" htmlFor="pn" required><Input id="pn" value={patient.patientName} onChange={(e) => setPatient({ ...patient, patientName: e.target.value })} /></Field>
              <Field label="Age (years)" htmlFor="pa" required><Input id="pa" type="number" min={0} max={120} value={patient.ageYears} onChange={(e) => setPatient({ ...patient, ageYears: e.target.value })} /></Field>
              <Field label="Sex" htmlFor="ps"><Select id="ps" value={patient.sex} onChange={(e) => setPatient({ ...patient, sex: e.target.value })}><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option><option value="UNDISCLOSED">Prefer not to say</option></Select></Field>
              <Field label="Contact mobile" htmlFor="pp" required><Input id="pp" type="tel" value={patient.contactPhone} onChange={(e) => setPatient({ ...patient, contactPhone: e.target.value.replace(/\s/g, '') })} /></Field>
              <Field label="Treating / referring doctor" htmlFor="pd" className="sm:col-span-2"><Input id="pd" value={patient.treatingDoctor} onChange={(e) => setPatient({ ...patient, treatingDoctor: e.target.value })} /></Field>
              <Field label="Clinical summary" htmlFor="pcs" hint="Brief summary from the treating doctor. HNW does not provide medical advice." className="sm:col-span-2" required><Textarea id="pcs" value={patient.clinicalSummary} onChange={(e) => setPatient({ ...patient, clinicalSummary: e.target.value })} /></Field>
            </CardBody>
          </Card>
        )}
        {q && q.checklist.length > 0 && (
          <Card>
            <CardHeader title="Compliance checklist for this request" description="You and the provider complete these after submitting. Approval is blocked until all required items are satisfied." />
            <CardBody><ul className="space-y-1.5 text-sm">{q.checklist.map((c) => <li key={c.code}><span className="font-medium text-navy">{c.label}</span> <span className="text-xs text-slate-400">· {c.party === 'SYSTEM' ? 'HNW verifies' : c.party === 'PROVIDER' ? 'provider' : 'you'}{c.required ? '' : ' · optional'}</span></li>)}</ul></CardBody>
          </Card>
        )}
        <Card>
          <CardBody className="space-y-3">
            {(q?.eligibility.notices ?? r.eligibility.MEMBER.notices).map((n) => <Notice key={n} tone={n.includes('112') ? 'danger' : 'warning'}>{n}</Notice>)}
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>I understand that availability is not guaranteed until the provider approves (and, for beds, verifies the bed), and that in an emergency I must call 112 / 108. I consent to sharing the details above with this provider for this request.</span>
            </label>
            {submit.error && <Notice tone="danger">{(submit.error as Error).message}</Notice>}
            <Button type="submit" size="lg" className="w-full" loading={submit.isPending} disabled={!ack || !purpose || !!blocked || !q}>Send request</Button>
          </CardBody>
        </Card>
      </form>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:h-fit">
        <Card>
          <CardHeader title="Estimate" description={r.title} />
          <CardBody className="space-y-2 text-sm">
            {qq.isFetching && !q && <LoadingBlock rows={2} />}
            {qq.error && <Notice tone="danger">{(qq.error as Error).message}</Notice>}
            {q && (
              <>
                <Row k={`${q.quote.billableUnits} × ${humanize(q.quote.unit)} × ${q.quote.quantity}`} v={formatINR(q.quote.subtotalPaise)} />
                {q.quote.cgstPaise > 0 && <Row k="CGST" v={formatINR(q.quote.cgstPaise)} />}
                {q.quote.sgstPaise > 0 && <Row k="SGST" v={formatINR(q.quote.sgstPaise)} />}
                {q.quote.igstPaise > 0 && <Row k="IGST" v={formatINR(q.quote.igstPaise)} />}
                <Row k="Total" v={formatINR(q.quote.totalPaise)} strong />
                <Row k="Advance on agreement" v={formatINR(q.quote.advancePaise)} />
                <Row k="Balance on completion" v={formatINR(q.quote.balancePaise)} />
                <div className="pt-2">
                  {!q.eligibility.eligible ? <Notice tone="danger">{q.eligibility.reasons.join(' ')}</Notice>
                    : !q.capacity.covered || q.capacity.blocked ? <Notice tone="warning">The provider has not opened availability for these times.</Notice>
                    : q.capacity.free < quantity ? <Notice tone="warning">Only {q.capacity.free} unit(s) free for these times.</Notice>
                    : <Notice tone="success">{q.capacity.free} unit(s) currently open for these times (not yet reserved).</Notice>}
                </div>
              </>
            )}
          </CardBody>
        </Card>
      </aside>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className={`flex justify-between ${strong ? 'border-t border-navy-50 pt-2 font-semibold text-navy' : 'text-slate-600'}`}><span>{k}</span><span>{v}</span></div>;
}

export default function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <nav className="mb-2 text-sm text-slate-500"><Link href={`/marketplace/resources/${id}`} className="hover:underline">← Back to listing</Link></nav>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight text-navy">Request booking</h1>
      <RequireAuth>{(me) => <BookForm id={id} me={me} />}</RequireAuth>
    </div>
  );
}

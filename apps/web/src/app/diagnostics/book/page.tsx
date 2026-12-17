'use client';
import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, FileText, Gift, Home, Info, Building2, ScanLine } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea, cn } from '@hnw/ui';
import { LAB_SLOT_LABEL, needsPrescription, slotKindFor, type LabSlotKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth, type Me } from '@/lib/session';
import { fmtDate, fmtTime, formatINR } from '@/lib/format';
import { useEntitlements, useVault, type LabProfile, type LabSlot } from '@/lib/labs';
import { TestRow } from '@/components/lab-ui';

const dayKey = (d: string) => new Date(new Date(d).getTime() + 330 * 60_000).toISOString().slice(0, 10);

function SlotChooser({ slots, value, onChange, member }: { slots: LabSlot[]; value: string; onChange: (id: string) => void; member: boolean }) {
  const days = useMemo(() => {
    const m = new Map<string, LabSlot[]>();
    for (const s of slots) m.set(dayKey(s.startsAt), [...(m.get(dayKey(s.startsAt)) ?? []), s]);
    return [...m.entries()];
  }, [slots]);
  const [day, setDay] = useState<string | null>(null);
  const active = days.find(([k]) => k === day) ?? days[0];
  if (!days.length) return <EmptyState icon={<CalendarDays className="h-8 w-8" />} title="No open times" description="This lab has not opened times for this visit type in the next two weeks. Try another lab." />;
  return (
    <div>
      <div role="tablist" aria-label="Choose a day" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        {days.map(([k, list]) => (
          <button key={k} type="button" role="tab" aria-selected={active[0] === k} onClick={() => setDay(k)} className={cn('flex shrink-0 flex-col items-center rounded-2xl px-4 py-2 text-sm ring-1 transition', active[0] === k ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-navy-100 hover:bg-soft')}>
            <span className="font-semibold">{fmtDate(list[0].startsAt)}</span>
            <span className={cn('text-[11px]', active[0] === k ? 'text-white/70' : 'text-slate-500')}>{list.filter((s) => s.open > 0 || (member && s.memberOpen > 0)).length} open</span>
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {active[1].map((s) => {
          const ok = s.open > 0 || (member && s.memberOpen > 0);
          const reserved = s.open === 0 && s.memberOpen > 0;
          return (
            <button key={s.id} type="button" disabled={!ok} onClick={() => onChange(s.id)} aria-pressed={value === s.id} className={cn('min-w-[5.5rem] rounded-xl px-3 py-2 text-sm font-medium ring-1 transition', !ok ? 'cursor-not-allowed bg-slate-50 text-slate-400 line-through ring-slate-100' : value === s.id ? 'bg-orange text-white ring-orange' : reserved ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-white text-navy ring-navy-100 hover:bg-soft')}>
              {fmtTime(s.startsAt)}
              {reserved && <span className="block text-[10px] font-semibold uppercase">Member</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BookForm({ me }: { me: Me }) {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const labId = sp.get('lab') ?? '';
  const initialTests = (sp.get('tests') ?? '').split(',').filter(Boolean);
  const lab = useQuery({ queryKey: ['labs', 'lab', labId], queryFn: () => api<LabProfile>(`/labs/${labId}`), enabled: !!labId });
  const ent = useEntitlements();
  const rxList = useQuery({ queryKey: ['tele', 'prescriptions'], queryFn: () => api<Array<{ id: string; code: string; issuedAt: string; validUntil: string; body: { doctor: { name: string }; diagnosis: string } }>>('/tele/prescriptions') });
  const vault = useVault('PRESCRIPTION');
  const [testIds, setTestIds] = useState<string[]>(initialTests);
  const [home, setHome] = useState(sp.get('home') === '1');
  const [slotId, setSlotId] = useState('');
  const [p, setP] = useState({ patientName: me.name.replace(/\s*\(Sample\)$/, ''), patientAge: '', patientSex: '', guardianName: '', phone: '', address: '', pincode: '' });
  const orderCode = (sp.get('order') ?? '').toUpperCase();
  const [rx, setRx] = useState({ source: orderCode ? 'hnw' : '', rxCode: orderCode, rxRecordId: '', referringDoctor: '', clinicalReason: '' });
  const orders = useQuery({ queryKey: ['member', 'test-orders'], queryFn: () => api<Array<{ id: string; code: string; status: string; issuedAt: string; doctor: { name: string } | null; items: Array<{ name: string }> }>>('/member/test-orders') });
  const validOrders = (orders.data ?? []).filter((o) => o.status === 'ISSUED');
  const [useBenefit, setUseBenefit] = useState(true);
  const [prep, setPrep] = useState(false);
  const [consent, setConsent] = useState(false);
  const [key] = useState(() => `lab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  const tests = (lab.data?.tests ?? []).filter((t) => testIds.includes(t.id));
  const kind = tests.length ? slotKindFor(tests, home) : null;
  const slotKind: LabSlotKind | null = kind && !('error' in kind) ? kind.kind : null;
  const slots = useQuery({ queryKey: ['labs', 'slots', labId, slotKind], queryFn: () => api<LabSlot[]>(`/labs/${labId}/slots?kind=${slotKind}`), enabled: !!slotKind });
  useEffect(() => setSlotId(''), [slotKind]);
  const benefit = (ent.data?.items ?? []).find((i) => i.live && i.lab?.id === labId && tests.some((t) => t.benefitCode === i.code));
  const canBenefit = !!benefit && (benefit.remaining ?? 1) > 0;
  const covered = new Set(canBenefit && useBenefit ? tests.filter((t) => t.benefitCode === benefit!.code).map((t) => t.id) : []);
  const pay = tests.reduce((s, t) => s + (covered.has(t.id) ? 0 : t.pricePaise), 0);
  const rxNeeded = tests.some(needsPrescription);
  const homeOk = tests.length > 0 && tests.every((t) => t.homeCollection);

  const book = useMutation({
    mutationFn: () => api<{ id: string }>('/diagnostics/bookings', {
      body: {
        labId, testIds, slotId, home, patientName: p.patientName, patientAge: Number(p.patientAge), patientSex: p.patientSex, guardianName: p.guardianName || undefined, phone: p.phone,
        address: home ? p.address : undefined, pincode: home ? p.pincode : undefined,
        rxCode: rx.source === 'hnw' ? rx.rxCode : undefined, rxRecordId: rx.source === 'vault' ? rx.rxRecordId : undefined, referringDoctor: rx.referringDoctor || undefined, clinicalReason: rx.clinicalReason || undefined,
        useBenefit: canBenefit && useBenefit, prepAcknowledged: prep, consent, idempotencyKey: key,
      },
    }),
    onSuccess: (b) => { qc.invalidateQueries({ queryKey: ['labs'] }); router.push(`/diagnostics/bookings/${b.id}?new=1`); },
  });

  if (!labId) return <EmptyState title="Choose a lab first" description="Pick tests at a lab, then continue to booking." action={<Link href="/diagnostics/labs" className="font-semibold text-orange-600">Find a lab</Link>} />;
  if (lab.isLoading) return <LoadingBlock rows={8} />;
  if (lab.error) return <ErrorState error={lab.error} onRetry={() => lab.refetch()} />;
  const L = lab.data!;
  const minor = Number(p.patientAge) > 0 && Number(p.patientAge) < 18;
  const ready = tests.length && slotKind && slotId && p.patientName && p.patientAge && p.patientSex && /^[6-9]\d{9}$/.test(p.phone) && (!home || (p.address.length >= 10 && /^\d{6}$/.test(p.pincode))) && (!minor || p.guardianName.length >= 2) && (!rxNeeded || (rx.source === 'hnw' ? rx.rxCode : rx.source === 'vault' ? rx.rxRecordId : false)) && prep && consent;
  const preps = tests.filter((t) => t.preparation || t.fastingHours);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <Card>
          <CardHeader title="1. Tests" description={`At ${L.displayName}, ${L.city}`} action={<Link href={`/diagnostics/labs/${L.id}`} className="text-sm font-medium text-orange-600 hover:underline">Add tests</Link>} />
          <CardBody className="space-y-2">
            {tests.length === 0 ? <p className="text-sm text-slate-500">No tests chosen.</p> : tests.map((t) => <TestRow key={t.id} t={t} selected onToggle={() => setTestIds((x) => x.filter((i) => i !== t.id))} />)}
            {kind && 'error' in kind && <Notice tone="warning">{kind.error}</Notice>}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="2. Where and when" />
          <CardBody className="space-y-4">
            {slotKind === 'IMAGING' ? (
              <p className="flex items-center gap-2 text-sm text-navy"><ScanLine className="h-4 w-4 text-orange" /> Scans are done at the centre. Choose a time.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {[{ v: false, icon: Building2, title: 'Visit the lab', text: L.addressLine }, { v: true, icon: Home, title: 'Home sample collection', text: homeOk ? 'A phlebotomist visits your address' : 'Not available for one or more tests' }].map((o) => (
                  <button key={o.title} type="button" disabled={o.v && !homeOk} onClick={() => setHome(o.v)} aria-pressed={home === o.v} className={cn('flex items-start gap-3 rounded-2xl p-4 text-left ring-1 transition disabled:opacity-50', home === o.v ? 'bg-orange-50 ring-orange-300' : 'bg-white ring-navy-100 hover:bg-soft')}>
                    <o.icon className="mt-0.5 h-5 w-5 text-orange" aria-hidden /><span><span className="block font-semibold text-navy">{o.title}</span><span className="text-xs text-slate-500">{o.text}</span></span>
                  </button>
                ))}
              </div>
            )}
            {slotKind && (slots.isLoading ? <LoadingBlock rows={2} /> : slots.error ? <ErrorState error={slots.error} /> : <SlotChooser slots={slots.data!} value={slotId} onChange={setSlotId} member={canBenefit && useBenefit} />)}
            {slotKind && <p className="text-xs text-slate-500">{LAB_SLOT_LABEL[slotKind]} · times shown in India time.</p>}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="3. Patient" description="Shared only with this lab. Encrypted at rest." />
          <CardBody className="grid gap-4 sm:grid-cols-6">
            <Field label="Patient name" htmlFor="pn" required className="sm:col-span-3"><Input id="pn" value={p.patientName} onChange={(e) => setP({ ...p, patientName: e.target.value })} /></Field>
            <Field label="Age" htmlFor="pa" required className="sm:col-span-1"><Input id="pa" inputMode="numeric" value={p.patientAge} onChange={(e) => setP({ ...p, patientAge: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></Field>
            <Field label="Sex" htmlFor="ps" required className="sm:col-span-2"><Select id="ps" value={p.patientSex} onChange={(e) => setP({ ...p, patientSex: e.target.value })}><option value="">Choose</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></Select></Field>
            {minor && <Field label="Parent or guardian" htmlFor="pg" required hint="Needed for patients under 18" className="sm:col-span-3"><Input id="pg" value={p.guardianName} onChange={(e) => setP({ ...p, guardianName: e.target.value })} /></Field>}
            <Field label="Mobile number" htmlFor="pp" required hint="The lab calls this number" className="sm:col-span-3"><Input id="pp" inputMode="tel" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} /></Field>
            {home && <>
              <Field label="Collection address" htmlFor="pad" required className="sm:col-span-4"><Textarea id="pad" rows={2} value={p.address} onChange={(e) => setP({ ...p, address: e.target.value })} /></Field>
              <Field label="PIN code" htmlFor="ppin" required className="sm:col-span-2"><Input id="ppin" inputMode="numeric" value={p.pincode} onChange={(e) => setP({ ...p, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })} /></Field>
            </>}
          </CardBody>
        </Card>

        {rxNeeded && (
          <Card>
            <CardHeader title="4. Doctor’s prescription" description="Scans and some tests are done only when a doctor has asked for them. The lab checks the prescription before your test." />
            <CardBody className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2">
                {[{ v: 'hnw', title: 'HNW e-prescription or test order', text: `${(rxList.data?.length ?? 0) + validOrders.length} in your account` }, { v: 'vault', title: 'From my medical records', text: `${vault.data?.length ?? 0} prescription${vault.data?.length === 1 ? '' : 's'} saved` }].map((o) => (
                  <button key={o.v} type="button" onClick={() => setRx({ ...rx, source: o.v })} aria-pressed={rx.source === o.v} className={cn('flex items-start gap-3 rounded-2xl p-4 text-left ring-1', rx.source === o.v ? 'bg-orange-50 ring-orange-300' : 'bg-white ring-navy-100 hover:bg-soft')}>
                    <FileText className="mt-0.5 h-5 w-5 text-orange" /><span><span className="block font-semibold text-navy">{o.title}</span><span className="text-xs text-slate-500">{o.text}</span></span>
                  </button>
                ))}
              </div>
              {rx.source === 'hnw' && <Field label="E-prescription or test order" htmlFor="rxc" required><Select id="rxc" value={rx.rxCode} onChange={(e) => setRx({ ...rx, rxCode: e.target.value })}><option value="">Choose</option>{validOrders.length > 0 && <optgroup label="Test orders from your doctor">{validOrders.map((o) => <option key={o.id} value={o.code}>{o.code} · {o.doctor?.name ?? 'Doctor'} · {o.items.map((i) => i.name).join(', ').slice(0, 60)}</option>)}</optgroup>}{(rxList.data ?? []).length > 0 && <optgroup label="E-prescriptions">{(rxList.data ?? []).map((r) => <option key={r.id} value={r.code}>{r.code} · {r.body.doctor.name} · {fmtDate(r.issuedAt)}</option>)}</optgroup>}</Select></Field>}
              {rx.source === 'vault' && (
                (vault.data ?? []).length ? <Field label="Prescription" htmlFor="rxr" required><Select id="rxr" value={rx.rxRecordId} onChange={(e) => setRx({ ...rx, rxRecordId: e.target.value })}><option value="">Choose</option>{vault.data!.map((r) => <option key={r.id} value={r.id}>{r.title} · {fmtDate(r.recordDate)}</option>)}</Select></Field>
                : <Notice tone="info">No prescriptions saved yet. <Link className="underline" href="/diagnostics/records/upload?kind=PRESCRIPTION">Upload one</Link> and come back.</Notice>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Referring doctor" htmlFor="rd"><Input id="rd" value={rx.referringDoctor} onChange={(e) => setRx({ ...rx, referringDoctor: e.target.value })} /></Field>
                <Field label="Reason for the test" htmlFor="cr" hint="As written by your doctor"><Input id="cr" value={rx.clinicalReason} onChange={(e) => setRx({ ...rx, clinicalReason: e.target.value })} /></Field>
              </div>
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader title={`${rxNeeded ? 5 : 4}. Preparation`} />
          <CardBody className="space-y-3">
            {preps.length === 0 ? <p className="text-sm text-slate-600">No special preparation is needed for these tests.</p> : preps.map((t) => (
              <div key={t.id} className="rounded-2xl bg-soft p-4 text-sm"><p className="font-semibold text-navy">{t.name}</p>{t.fastingHours > 0 && <p className="text-amber-800">Fast for {t.fastingHours} hours before (water is fine).</p>}{t.preparation && <p className="text-slate-700">{t.preparation}</p>}</div>
            ))}
            <label className="flex items-start gap-2 text-sm text-navy"><input type="checkbox" checked={prep} onChange={(e) => setPrep(e.target.checked)} className="mt-0.5 h-4 w-4 accent-orange" /> I have read the preparation instructions.</label>
            <label className="flex items-start gap-2 text-sm text-navy"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-orange" /> I consent to {L.displayName} collecting and testing these samples, and to my report being saved to my HNW medical records.</label>
          </CardBody>
        </Card>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <Card>
          <CardHeader title="Summary" />
          <CardBody className="space-y-3 text-sm">
            {tests.map((t) => <div key={t.id} className="flex justify-between gap-2"><span className="text-slate-600">{t.name}</span><span className={cn('font-medium', covered.has(t.id) ? 'text-slate-400 line-through' : 'text-navy')}>{formatINR(t.pricePaise)}</span></div>)}
            {canBenefit && (
              <label className="flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">
                <input type="checkbox" checked={useBenefit} onChange={(e) => setUseBenefit(e.target.checked)} className="mt-0.5 h-4 w-4 accent-orange" />
                <span><Gift className="mr-1 inline h-4 w-4" />Use “{benefit!.title}” — {benefit!.remaining ?? '∞'} left. Returned if you cancel 2 hours ahead.</span>
              </label>
            )}
            <div className="flex items-baseline justify-between border-t border-navy-50 pt-3"><span className="font-semibold text-navy">To pay now</span><span className="text-xl font-bold text-navy">{pay === 0 && tests.length ? 'Covered' : formatINR(pay)}</span></div>
            {book.error && <Notice tone="danger">{(book.error as Error).message}</Notice>}
            <Button variant="accent" className="w-full" disabled={!ready || book.isPending} onClick={() => book.mutate()}>{book.isPending ? 'Booking…' : pay > 0 ? `Pay ${formatINR(pay)} & book` : 'Confirm booking'}</Button>
            <p className="flex items-start gap-1.5 text-xs text-slate-500"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Payments run in test mode in this demo — no money is taken. Full refund if you cancel 2 hours ahead or the lab cancels.</p>
          </CardBody>
        </Card>
      </aside>
    </div>
  );
}

export default function BookTests() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-2xl font-bold text-navy">Book tests</h1>
      <Suspense fallback={<LoadingBlock rows={8} />}><RequireAuth>{(me) => <BookForm me={me} />}</RequireAuth></Suspense>
    </div>
  );
}

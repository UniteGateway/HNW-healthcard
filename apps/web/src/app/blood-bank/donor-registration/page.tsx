'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { HeartHandshake } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, Select, buttonClass } from '@hnw/ui';
import { BLOOD_GROUP_LABEL, DONOR_RULES } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { useDonor } from '@/lib/blood';
import { GROUP_ORDER, GroupChip, MemberPage } from '@/components/blood-ui';

function Form() {
  const qc = useQueryClient();
  const q = useDonor();
  const [f, setF] = useState({ bloodGroup: '', weightKg: '', dateOfBirth: '', sex: '', city: '', availableForAlerts: true, consent: false });
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const d = q.data;
    if (!d) return;
    if (d.donor) setF({ bloodGroup: d.donor.bloodGroup ?? '', weightKg: String(d.donor.weightKg), dateOfBirth: d.donor.dateOfBirth?.slice(0, 10) ?? '', sex: d.donor.sex ?? '', city: d.donor.city, availableForAlerts: d.donor.availableForAlerts, consent: true });
    else if (d.prefill) setF((x) => ({ ...x, dateOfBirth: d.prefill!.dateOfBirth?.slice(0, 10) ?? '', sex: d.prefill!.sex ?? '', city: d.prefill!.city ?? '' }));
  }, [q.data]);
  const m = useMutation({
    mutationFn: () => api('/blood/donor', { method: 'PUT', body: { ...f, bloodGroup: f.bloodGroup || null, weightKg: Number(f.weightKg) } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['blood'] }); setSaved(true); },
  });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const d = q.data?.donor;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <form onSubmit={(e) => { e.preventDefault(); setSaved(false); m.mutate(); }}>
        <Card><CardHeader title={d ? 'Your donor details' : 'Your details'} description="Used to check you can donate safely. Your health answers are encrypted." /><CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Blood group" htmlFor="bg" hint={d?.groupConfirmed ? 'Confirmed by a blood centre — cannot be changed here' : 'If you don’t know, leave it — the centre will test it'}>
            <Select id="bg" value={f.bloodGroup} onChange={set('bloodGroup')} disabled={d?.groupConfirmed}><option value="">I don’t know</option>{GROUP_ORDER.map((g) => <option key={g} value={g}>{BLOOD_GROUP_LABEL[g]}</option>)}</Select>
          </Field>
          <Field label="Weight (kg)" htmlFor="wt" required hint={`At least ${DONOR_RULES.minWeightKg} kg`}><Input id="wt" type="number" min={30} max={250} value={f.weightKg} onChange={set('weightKg')} required /></Field>
          <Field label="Date of birth" htmlFor="dob" required hint={`Donors are ${DONOR_RULES.minAge}–${DONOR_RULES.maxAge}`}><Input id="dob" type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} required /></Field>
          <Field label="Sex" htmlFor="sex" required hint="Sets the gap between donations"><Select id="sex" value={f.sex} onChange={set('sex')} required><option value="">Choose</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></Select></Field>
          <Field label="City" htmlFor="city" required><Input id="city" value={f.city} onChange={set('city')} required /></Field>
          <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={f.availableForAlerts} onChange={(e) => setF({ ...f, availableForAlerts: e.target.checked })} /> <span>Alert me when a patient near me needs my blood group. Alerts are anonymous and you can say no every time.</span></label>
          {!d && <label className="flex items-start gap-2 rounded-2xl bg-navy-50 p-3 text-sm sm:col-span-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} required /> <span>I agree that HNW stores these details and my donation history and shares them with the blood centres I book with. I donate voluntarily and expect no payment. I can withdraw at any time in Privacy settings.</span></label>}
          {m.error && <Notice tone="danger" className="sm:col-span-2">{m.error instanceof ApiError ? m.error.message : 'Could not save'}</Notice>}
          {saved && <Notice tone="success" className="sm:col-span-2" title="Saved">Next, answer a few quick questions to check you can donate. <Link href="/blood-bank/eligibility-screening" className="font-semibold underline">Check eligibility</Link></Notice>}
          <div className="sm:col-span-2"><Button type="submit" variant="accent" disabled={m.isPending}>{m.isPending ? 'Saving…' : d ? 'Save changes' : 'Register as a donor'}</Button></div>
        </CardBody></Card>
      </form>
      <aside className="space-y-4">
        {d ? (
          <Card className="overflow-hidden"><div className="flex items-center gap-4 bg-gradient-to-br from-rose-600 to-rose-800 p-5 text-white"><GroupChip group={d.bloodGroup} size="lg" /><div><p className="font-semibold">{d.name}</p><p className="font-mono text-sm text-rose-100">{d.donorCode}</p></div></div>
            <CardBody className="text-sm"><Link href="/blood-bank/donation-appointment" className={buttonClass({ variant: 'accent', size: 'sm' })}>Book a donation</Link></CardBody></Card>
        ) : (
          <Card><CardBody className="space-y-2 text-sm text-slate-600"><HeartHandshake className="h-8 w-8 text-rose-600" /><p className="font-semibold text-navy">Who can donate?</p><ul className="list-disc space-y-1 pl-5"><li>Aged {DONOR_RULES.minAge}–{DONOR_RULES.maxAge} (first-time donors up to {DONOR_RULES.maxFirstTimeAge})</li><li>Weigh at least {DONOR_RULES.minWeightKg} kg</li><li>Every 3 months for men, 4 months for women</li><li>Feeling well on the day</li></ul></CardBody></Card>
        )}
        <p className="text-xs text-slate-500">Donation is always voluntary and unpaid, as Indian law requires. Never pay or accept money for blood.</p>
      </aside>
    </div>
  );
}
export default function DonorRegistration() {
  return <MemberPage title="Become a blood donor" description="One donation can help up to three patients. Registering takes a minute."><RequireAuth>{() => <Form />}</RequireAuth></MemberPage>;
}

'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, Notice, Select } from '@hnw/ui';
import { BSQUARE_LIMITS, CHILD_CONSENT_INFO, CHILD_CONSENT_PURPOSES, RELATIONSHIP_LABEL, type ChildConsentPurpose } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import type { Details, Family } from '@/lib/member';
import { BsqPage, CHILD_KEY } from '@/components/bsquare-ui';

function Form({ existing }: { existing: string[] }) {
  const router = useRouter();
  const qc = useQueryClient();
  const details = useQuery({ queryKey: ['details'], queryFn: () => api<Details>('/me/details') }).data;
  const family = useQuery({ queryKey: ['family'], queryFn: () => api<Family>('/me/family') }).data;
  const kids = (family?.members ?? []).filter((m) => m.relation === 'CHILD' && m.age < BSQUARE_LIMITS.maxAgeYears && !existing.includes(m.name));
  const [f, setF] = useState({ familyMemberId: '', name: '', dateOfBirth: '', sex: '', relationship: 'MOTHER' });
  const [purposes, setPurposes] = useState<ChildConsentPurpose[]>(['PROFILE', 'GROWTH_TRACKING']);
  const [declaration, setDeclaration] = useState(false);
  const m = useMutation({
    mutationFn: () => {
      const fm = kids.find((k) => k.id === f.familyMemberId);
      const child = fm ? { name: fm.name, dateOfBirth: fm.dateOfBirth.slice(0, 10), sex: fm.sex, familyMemberId: fm.id } : { name: f.name, dateOfBirth: f.dateOfBirth, sex: f.sex };
      return api<{ id: string }>('/bsq/children', { method: 'POST', body: { child, consent: { purposes, relationship: f.relationship, declaration } } });
    },
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['bsq'] }); localStorage.setItem(CHILD_KEY, r.id); router.push(`/bsquare/child-card?child=${r.id}&new=1`); },
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const toggle = (p: ChildConsentPurpose) => setPurposes((xs) => (xs.includes(p) ? xs.filter((x) => x !== p) : [...xs, p]));
  const usingFamily = !!f.familyMemberId;
  const ready = declaration && purposes.includes('PROFILE') && (usingFamily || (f.name.trim().length > 1 && f.dateOfBirth && f.sex));
  if (details && !details.phoneVerified) {
    return <Notice tone="warning" title="Verify your mobile number first">Consent for a child must come from a verified parent or guardian. <Link href="/auth/mobile-otp?next=/bsquare/child-registration" className="font-semibold underline">Verify your number</Link>, then come back.</Notice>;
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
      <Card>
        <CardHeader title="About your child" description="Only what BSquare needs. No photo, no Aadhaar." />
        <CardBody className="space-y-4">
          {kids.length > 0 && (
            <Field label="Already in your family list?" htmlFor="fm">
              <Select id="fm" value={f.familyMemberId} onChange={set('familyMemberId')}>
                <option value="">No, add a new child</option>
                {kids.map((k) => <option key={k.id} value={k.id}>{k.name} ({k.age} years)</option>)}
              </Select>
            </Field>
          )}
          {!usingFamily && (
            <>
              <Field label="Child’s full name" htmlFor="name" required><Input id="name" value={f.name} onChange={set('name')} autoComplete="off" required /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Date of birth" htmlFor="dob" required hint="Under 18"><Input id="dob" type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} max={new Date().toISOString().slice(0, 10)} required /></Field>
                <Field label="Sex" htmlFor="sex" required><Select id="sex" value={f.sex} onChange={set('sex')} required><option value="">Choose</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></Select></Field>
              </div>
            </>
          )}
          <Field label="You are the child’s" htmlFor="rel" required>
            <Select id="rel" value={f.relationship} onChange={set('relationship')}>{Object.entries(RELATIONSHIP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Your consent" description={`Version ${BSQUARE_LIMITS.consentVersion}. You can change any of these later.`} />
        <CardBody className="space-y-3">
          {CHILD_CONSENT_PURPOSES.filter((p) => p !== 'SCHOOL_SCREENING' && p !== 'SCHOOL_COMMUNICATIONS').map((p) => (
            <label key={p} className="flex gap-3 rounded-2xl p-3 ring-1 ring-navy-100 has-[:checked]:bg-sky-50 has-[:checked]:ring-sky-200">
              <input type="checkbox" className="mt-1" checked={purposes.includes(p)} disabled={CHILD_CONSENT_INFO[p].required} onChange={() => toggle(p)} />
              <span className="text-sm"><span className="font-semibold text-navy">{CHILD_CONSENT_INFO[p].label}{CHILD_CONSENT_INFO[p].required && ' (required)'}</span><br /><span className="text-slate-600">{CHILD_CONSENT_INFO[p].text}</span></span>
            </label>
          ))}
          <p className="text-xs text-slate-500">School screening and school messages are asked for when you link a school.</p>
          <label className="flex gap-3 rounded-2xl bg-navy-50 p-3 text-sm">
            <input type="checkbox" className="mt-1" checked={declaration} onChange={(e) => setDeclaration(e.target.checked)} />
            <span><span className="font-semibold text-navy">I am this child’s parent or lawful guardian</span> and I give the consents ticked above. I understand I can withdraw any of them at any time.</span>
          </label>
          {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
          <Button type="submit" variant="accent" className="w-full" loading={m.isPending} disabled={!ready}><ShieldCheck className="h-4 w-4" /> Add child and give consent</Button>
        </CardBody>
      </Card>
    </form>
  );
}

export default function ChildRegistration() {
  return (
    <BsqPage needChild={false} title="Add a child" description="Create a BSquare profile with your consent. Only you, as the parent or guardian, can see it.">
      {(_c, _me, all) => <Form existing={all.map((c) => c.name)} />}
    </BsqPage>
  );
}

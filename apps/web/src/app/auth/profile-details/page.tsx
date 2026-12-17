'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, Field, Input, LoadingBlock, Notice, Select } from '@hnw/ui';
import { LANGUAGES } from '@hnw/validation';
import { api } from '@/lib/api';
import { OnboardingPage } from '@/components/onboarding';
import type { Details } from '@/lib/member';

function Form() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['details'], queryFn: () => api<Details>('/me/details') });
  const [f, setF] = useState({ name: '', city: '', dateOfBirth: '', sex: '', language: 'en' });
  useEffect(() => { if (q.data) setF({ name: q.data.name, city: q.data.city ?? '', dateOfBirth: q.data.dateOfBirth?.slice(0, 10) ?? '', sex: q.data.sex ?? '', language: q.data.language }); }, [q.data]);
  const m = useMutation({
    mutationFn: () => api<Details>('/me/details', { method: 'PATCH', body: { name: f.name, city: f.city || undefined, dateOfBirth: f.dateOfBirth || undefined, sex: f.sex || undefined, language: f.language } }),
    onSuccess: (d) => { qc.setQueryData(['details'], d); qc.invalidateQueries({ queryKey: ['me'] }); },
  });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  return (
    <Card><CardBody>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <Field label="Full name, as on your ID" htmlFor="p-name" required className="sm:col-span-2"><Input id="p-name" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Date of birth" htmlFor="p-dob" hint="Used to check age-based benefits and for doctors."><Input id="p-dob" type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} value={f.dateOfBirth} onChange={(e) => setF({ ...f, dateOfBirth: e.target.value })} /></Field>
        <Field label="Sex" htmlFor="p-sex"><Select id="p-sex" value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value })}><option value="">Prefer not to say</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></Select></Field>
        <Field label="City" htmlFor="p-city" hint="Benefits depend on which partners serve your city."><Input id="p-city" autoComplete="address-level2" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
        <Field label="Language" htmlFor="p-lang"><Select id="p-lang" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}{l.translated ? '' : ' (coming soon)'}</option>)}</Select></Field>
        {m.isSuccess && <Notice tone="success" className="sm:col-span-2">Saved.</Notice>}
        {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as Error).message}</Notice>}
        <div className="sm:col-span-2"><Button type="submit" variant="accent" loading={m.isPending} disabled={f.name.trim().length < 2}>Save details</Button></div>
      </form>
    </CardBody></Card>
  );
}

export default function ProfileDetailsPage() {
  return <OnboardingPage step={0} title="Your details" description="Tell us a little about you. Your details are shared with a provider only when you book with them.">{() => <Form />}</OnboardingPage>;
}

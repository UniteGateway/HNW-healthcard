'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { doctorProfileSchema } from '@hnw/validation';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { humanize } from '@/lib/format';
import { useDoctorMe } from '../console-data';

export default function DoctorProfile() {
  const qc = useQueryClient();
  const q = useDoctorMe();
  const [f, setF] = useState({ bio: '', qualifications: '', languages: '', yearsExperience: '0' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    const p = q.data?.professional;
    if (p) setF({ bio: p.bio ?? '', qualifications: p.qualifications ?? '', languages: p.languages.join(', '), yearsExperience: String(p.yearsExperience) });
  }, [q.data]);
  const body = () => ({ bio: f.bio, qualifications: f.qualifications, languages: f.languages.split(',').map((x) => x.trim()).filter(Boolean), yearsExperience: f.yearsExperience });
  const save = useMutation({ mutationFn: () => api('/doctor/me/profile', { method: 'PATCH', body: body() }), onSuccess: () => qc.invalidateQueries({ queryKey: ['doctor'] }) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const p = d.professional;
  const set = (k: keyof typeof f, v: string) => { setF((x) => ({ ...x, [k]: v })); save.reset(); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = doctorProfileSchema.safeParse(body());
    if (!r.success) { setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]))); return; }
    setErrors({});
    save.mutate();
  };
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Doctor console" title="My profile" description="How patients see you in search, booking and consultation pages." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px] [&>*]:min-w-0">
        <Card>
          <CardHeader title="Public profile" />
          <CardBody>
            <form className="space-y-4" onSubmit={submit} noValidate>
              <Field label="About you" htmlFor="d-bio" hint="Your approach and areas of interest. Plain text, up to 1,000 characters. No claims of cures or guaranteed results." error={errors.bio}><Textarea id="d-bio" rows={5} maxLength={1000} value={f.bio} onChange={(e) => set('bio', e.target.value)} /></Field>
              <Field label="Qualifications" htmlFor="d-qual" hint="As on your registration, e.g. MBBS, MD (Medicine)" error={errors.qualifications}><Input id="d-qual" maxLength={200} value={f.qualifications} onChange={(e) => set('qualifications', e.target.value)} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Languages" htmlFor="d-lang" hint="Separate with commas" error={errors.languages}><Input id="d-lang" value={f.languages} onChange={(e) => set('languages', e.target.value)} /></Field>
                <Field label="Years of experience" htmlFor="d-exp" error={errors.yearsExperience}><Input id="d-exp" type="number" min={0} max={60} value={f.yearsExperience} onChange={(e) => set('yearsExperience', e.target.value)} /></Field>
              </div>
              {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
              {save.isSuccess && <Notice tone="success">Saved. Patients see the change straight away.</Notice>}
              <Button type="submit" variant="accent" loading={save.isPending}>Save profile</Button>
            </form>
          </CardBody>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardBody className="space-y-2 text-sm">
              <p className="font-semibold text-navy">{p.fullName}</p>
              <div className="flex flex-wrap gap-2"><Badge tone="info">{humanize(p.role)}</Badge>{p.specialty && <Badge tone="neutral">{p.specialty}</Badge>}{p.isDemo && <Badge tone="neutral">Sample</Badge>}</div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-slate-500">Registration</dt><dd className="font-mono">{p.registrationNumber ?? '—'}</dd>
                <dt className="text-slate-500">Council</dt><dd>{p.registrationCouncil ?? '—'}</dd>
                <dt className="text-slate-500">Works at</dt><dd>{d.org.displayName}, {d.org.city}</dd>
                {d.departments.length > 0 && <><dt className="text-slate-500">Departments</dt><dd>{d.departments.map((x) => x.name).join(', ')}</dd></>}
              </dl>
            </CardBody>
          </Card>
          <Notice tone="info" title="Locked details"><span className="flex gap-2"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Name, registration, council and specialty come from your verified registration. Your hospital or practice administrator updates them, and HNW checks them again.</span></Notice>
        </div>
      </div>
    </div>
  );
}

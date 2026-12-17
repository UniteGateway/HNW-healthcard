'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select } from '@hnw/ui';
import { WORK_LABEL, WORK_TYPES, type FinancialProfile } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { WealthPage, inr, toPaise } from '@/components/wealth-ui';

const GOALS = [['HEALTH_COVER', 'Better health cover'], ['LIFE_COVER', 'Life cover for my family'], ['EMERGENCY_FUND', 'An emergency fund'], ['HOME', 'Buying a home'], ['EDUCATION', 'Children’s education'], ['RETIREMENT', 'Retirement'], ['DEBT_FREE', 'Paying off debt']] as const;
interface Resp { profile: FinancialProfile | null; updatedAt: string | null; age: number | null; hasDob: boolean; phoneVerified: boolean }

function Body() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['wealth', 'profile'], queryFn: () => api<Resp>('/wealth/profile') });
  const [f, setF] = useState({ employmentType: 'SALARIED', employer: '', income: '', emi: '0', dependants: '0', creditScore: '', city: '', goals: [] as string[] });
  useEffect(() => {
    const p = q.data?.profile;
    if (p) setF({ employmentType: p.employmentType, employer: p.employer ?? '', income: String(p.monthlyIncomePaise / 100), emi: String(p.existingEmiPaise / 100), dependants: String(p.dependants), creditScore: p.creditScore ? String(p.creditScore) : '', city: p.city, goals: p.goals });
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => api('/wealth/profile', { method: 'PUT', body: { employmentType: f.employmentType, employer: f.employer, monthlyIncomePaise: toPaise(f.income), existingEmiPaise: toPaise(f.emi || '0'), dependants: Number(f.dependants), creditScore: f.creditScore ? Number(f.creditScore) : undefined, city: f.city, goals: f.goals } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }),
  });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const income = toPaise(f.income || '0'), emi = toPaise(f.emi || '0');
  const foir = income ? Math.round((emi / income) * 100) : null;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader title="About your finances" description={d.updatedAt ? `Last updated ${fmtDate(d.updatedAt)}` : 'Not filled in yet'} />
        <CardBody>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid gap-4 sm:grid-cols-2">
            <Field label="Work" htmlFor="w"><Select id="w" value={f.employmentType} onChange={(e) => setF({ ...f, employmentType: e.target.value })}>{WORK_TYPES.map((t) => <option key={t} value={t}>{WORK_LABEL[t]}</option>)}</Select></Field>
            <Field label="Employer or business (optional)" htmlFor="e"><Input id="e" value={f.employer} onChange={(e) => setF({ ...f, employer: e.target.value })} maxLength={100} /></Field>
            <Field label="Take-home income a month (₹)" htmlFor="i"><Input id="i" inputMode="numeric" value={f.income} onChange={(e) => setF({ ...f, income: e.target.value })} required /></Field>
            <Field label="EMIs you already pay a month (₹)" htmlFor="m"><Input id="m" inputMode="numeric" value={f.emi} onChange={(e) => setF({ ...f, emi: e.target.value })} /></Field>
            <Field label="People who depend on you" htmlFor="dp"><Input id="dp" type="number" min={0} max={15} value={f.dependants} onChange={(e) => setF({ ...f, dependants: e.target.value })} /></Field>
            <Field label="Credit score, if you know it (optional)" htmlFor="cs" hint="300 to 900. Lenders check it themselves."><Input id="cs" type="number" min={300} max={900} value={f.creditScore} onChange={(e) => setF({ ...f, creditScore: e.target.value })} /></Field>
            <Field label="City" htmlFor="c"><Input id="c" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} required /></Field>
            <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm font-medium text-slate-700">What are you planning for?</legend>
              <div className="flex flex-wrap gap-2">{GOALS.map(([k, l]) => {
                const on = f.goals.includes(k);
                return <button type="button" key={k} aria-pressed={on} onClick={() => setF({ ...f, goals: on ? f.goals.filter((g) => g !== k) : [...f.goals, k] })} className={`rounded-full px-3 py-1.5 text-sm ring-1 ${on ? 'bg-navy text-white ring-navy' : 'bg-white ring-navy-100'}`}>{l}</button>;
              })}</div>
            </fieldset>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-3"><Button type="submit" variant="accent" loading={save.isPending}>Save profile</Button>{save.isSuccess && <span className="text-sm text-emerald-700">Saved.</span>}</div>
            {save.error && <Notice tone="danger" className="sm:col-span-2">{(save.error as ApiError).message}</Notice>}
          </form>
        </CardBody>
      </Card>
      <div className="space-y-4">
        <Card><CardBody className="space-y-2">
          <p className="text-sm text-slate-500">EMIs as a share of income</p>
          <p className="text-4xl font-bold text-navy">{foir == null ? '—' : `${foir}%`}</p>
          <div className="h-2 overflow-hidden rounded-full bg-navy-50"><div className={`h-full rounded-full ${foir != null && foir > 50 ? 'bg-orange' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, foir ?? 0)}%` }} /></div>
          <p className="text-xs text-slate-500">Most lenders want all EMIs under about 50% of take-home pay. You pay {inr(emi)} of {inr(income)}.</p>
        </CardBody></Card>
        {!d.hasDob && <Notice tone="warning">Add your date of birth in your account profile; partners need your age.</Notice>}
        {!d.phoneVerified && <Notice tone="warning">Verify your mobile number before applying, so partners can reach you.</Notice>}
        <Card><CardBody className="flex gap-3 text-sm text-slate-600"><Lock className="h-5 w-5 shrink-0 text-navy" /><p>Encrypted and private. HNW uses it only to show indicative eligibility. When you apply, a copy goes to that partner, with your consent.</p></CardBody></Card>
      </div>
    </div>
  );
}

export default function FinancialProfilePage() {
  return <WealthPage title="My financial profile" description="A few numbers that let you check eligibility before you apply."><Body /></WealthPage>;
}

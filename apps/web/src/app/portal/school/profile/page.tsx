'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileCheck2, Save } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select } from '@hnw/ui';
import { CREDENTIAL_LABELS, SCHOOL_BOARDS } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useSchool } from '@/lib/bsquare';
import { SchoolHeader, useSchoolOrg } from '@/components/bsquare-ui';

interface Profile {
  org: { id: string; displayName: string; legalName: string; city: string; state: string; addressLine: string; contactEmail: string; contactPhone: string; verificationStatus: string };
  profile: { board: (typeof SCHOOL_BOARDS)[number]; udiseCode: string | null; principalName: string; safeguardingLeadName: string; safeguardingLeadPhone: string; studentCount: number | null } | null;
  credentials: Array<{ id: string; type: string; number: string; issuingAuthority: string; expiresAt: string | null; status: string }>;
}
const BOARD: Record<string, string> = { CBSE: 'CBSE', ICSE: 'CISCE (ICSE/ISC)', STATE: 'State board', IB: 'IB', IGCSE: 'Cambridge (IGCSE)', OTHER: 'Other' };

export default function SchoolProfilePage() {
  const { org, canAdmin } = useSchoolOrg();
  const qc = useQueryClient();
  const q = useSchool<Profile>(org.id, 'profile');
  const [f, setF] = useState({ displayName: '', board: 'CBSE' as (typeof SCHOOL_BOARDS)[number], udiseCode: '', principalName: '', safeguardingLeadName: '', safeguardingLeadPhone: '', studentCount: '', contactEmail: '' });
  useEffect(() => {
    if (!q.data) return;
    const p = q.data.profile;
    setF({ displayName: q.data.org.displayName, board: p?.board ?? 'CBSE', udiseCode: p?.udiseCode ?? '', principalName: p?.principalName ?? '', safeguardingLeadName: p?.safeguardingLeadName ?? '', safeguardingLeadPhone: p?.safeguardingLeadPhone ?? '', studentCount: p?.studentCount ? String(p.studentCount) : '', contactEmail: q.data.org.contactEmail ?? '' });
  }, [q.data]);
  const m = useMutation({
    mutationFn: () => api(`/schools/${org.id}/profile`, { method: 'PUT', body: { displayName: f.displayName, board: f.board, udiseCode: f.udiseCode || undefined, principalName: f.principalName, safeguardingLeadName: f.safeguardingLeadName, safeguardingLeadPhone: f.safeguardingLeadPhone, studentCount: f.studentCount ? Number(f.studentCount) : undefined, contactEmail: f.contactEmail || undefined } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['school', org.id] }),
  });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="space-y-6">
      <SchoolHeader title="Profile & recognition" description="Details parents and providers see, and the people responsible for children’s safety." />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title="School profile" description={`${q.data.org.legalName} · ${q.data.org.addressLine}, ${q.data.org.city}, ${q.data.org.state}`} />
          <CardBody>
            <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="grid gap-3 sm:grid-cols-2">
              <fieldset disabled={!canAdmin} className="contents">
                <Field label="Display name" htmlFor="pd" className="sm:col-span-2"><Input id="pd" value={f.displayName} onChange={set('displayName')} required minLength={2} /></Field>
                <Field label="Board" htmlFor="pb"><Select id="pb" value={f.board} onChange={set('board')}>{SCHOOL_BOARDS.map((b) => <option key={b} value={b}>{BOARD[b]}</option>)}</Select></Field>
                <Field label="UDISE+ code" htmlFor="pu" hint="11 digits"><Input id="pu" inputMode="numeric" value={f.udiseCode} onChange={set('udiseCode')} pattern="\d{11}" /></Field>
                <Field label="Principal" htmlFor="pp"><Input id="pp" value={f.principalName} onChange={set('principalName')} required /></Field>
                <Field label="Students (approx.)" htmlFor="pn"><Input id="pn" type="number" min={1} value={f.studentCount} onChange={set('studentCount')} /></Field>
                <Field label="Safeguarding lead" htmlFor="sl"><Input id="sl" value={f.safeguardingLeadName} onChange={set('safeguardingLeadName')} required /></Field>
                <Field label="Safeguarding lead mobile" htmlFor="sp"><Input id="sp" inputMode="tel" value={f.safeguardingLeadPhone} onChange={set('safeguardingLeadPhone')} required /></Field>
                <Field label="Contact email" htmlFor="pe" className="sm:col-span-2"><Input id="pe" type="email" value={f.contactEmail} onChange={set('contactEmail')} /></Field>
              </fieldset>
              {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as ApiError).message}</Notice>}
              {m.isSuccess && <p className="text-sm text-emerald-700 sm:col-span-2">Saved.</p>}
              {canAdmin ? <div className="sm:col-span-2"><Button type="submit" variant="accent" loading={m.isPending}><Save className="h-4 w-4" /> Save profile</Button></div> : <p className="text-sm text-slate-500 sm:col-span-2">Only school admins can edit the profile.</p>}
            </form>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recognition" action={<Badge tone={q.data.org.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{q.data.org.verificationStatus.toLowerCase()}</Badge>} />
          <CardBody className="space-y-3 text-sm">
            {q.data.credentials.length ? q.data.credentials.map((c) => (
              <div key={c.id} className="rounded-2xl bg-soft p-3"><p className="font-medium text-navy">{CREDENTIAL_LABELS[c.type as keyof typeof CREDENTIAL_LABELS] ?? c.type}</p><p className="text-slate-600">{c.number} · {c.issuingAuthority}</p><p className="text-xs text-slate-500">{c.status.toLowerCase()}{c.expiresAt && ` · valid until ${fmtDate(c.expiresAt)}`}</p></div>
            )) : <p className="text-slate-500">No recognition details yet.</p>}
            <Link href={`/partner/${org.id}/verification`} className="inline-flex items-center gap-1 font-semibold text-orange-600 hover:underline"><FileCheck2 className="h-4 w-4" /> Manage recognition documents</Link>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

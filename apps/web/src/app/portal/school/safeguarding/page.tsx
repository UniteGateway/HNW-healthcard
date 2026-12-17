'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, PhoneCall, ShieldAlert } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Textarea } from '@hnw/ui';
import { SAFEGUARDING_CATEGORIES, SAFEGUARDING_CATEGORY_LABEL, SAFEGUARDING_HELP, type SafeguardingCategory } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { useSchool, type Concern } from '@/lib/bsquare';
import { SchoolHeader, useSchoolOrg } from '@/components/bsquare-ui';
import { ConcernCard, ConcernUpdate } from '@/components/safeguarding-ui';

function ReportForm({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ category: 'BULLYING' as SafeguardingCategory, description: '', childRef: '', immediateDanger: false });
  const m = useMutation({ mutationFn: () => api<{ code: string }>(`/schools/${orgId}/safeguarding`, { method: 'POST', body: { ...f, childRef: f.childRef || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['school', orgId] }); setF({ category: 'BULLYING', description: '', childRef: '', immediateDanger: false }); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category" htmlFor="gc"><Select id="gc" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as SafeguardingCategory })}>{SAFEGUARDING_CATEGORIES.map((c) => <option key={c} value={c}>{SAFEGUARDING_CATEGORY_LABEL[c]}</option>)}</Select></Field>
        <Field label="Student ID (optional)" htmlFor="gr" hint="Use the school ID rather than a name"><Input id="gr" value={f.childRef} onChange={(e) => setF({ ...f, childRef: e.target.value })} maxLength={60} /></Field>
      </div>
      <Field label="What happened" htmlFor="gd"><Textarea id="gd" rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required minLength={10} maxLength={3000} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.immediateDanger} onChange={(e) => setF({ ...f, immediateDanger: e.target.checked })} /> A child may be in danger right now</label>
      {f.immediateDanger && <Notice tone="danger" title="Call 112 first">Then record it here.</Notice>}
      {f.category === 'SEXUAL' && <Notice tone="warning" title="Mandatory reporting">Under the POCSO Act this must be reported to the police or Special Juvenile Police Unit. Record the referral below once made.</Notice>}
      {m.data && <p className="text-sm text-emerald-700">Recorded as {m.data.code}. The safeguarding lead and HNW have been told.</p>}
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="danger" loading={m.isPending}><ShieldAlert className="h-4 w-4" /> Record concern</Button>
    </form>
  );
}

export default function SafeguardingPage() {
  const { org, canAdmin, canOperate } = useSchoolOrg();
  const q = useSchool<{ lead: { name: string | null; phone: string | null }; concerns: Concern[] }>(canAdmin ? org.id : undefined, 'safeguarding');
  const [editing, setEditing] = useState<Concern | null>(null);
  return (
    <div className="space-y-6">
      <SchoolHeader title="Safeguarding" description="Record and follow up concerns about a child’s safety. Details are encrypted and seen only by the school’s leads and HNW’s safeguarding team." />
      <Notice tone="warning" title="Help now"><span className="inline-flex items-start gap-1"><PhoneCall className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{SAFEGUARDING_HELP}</span></Notice>
      {canOperate && <Card><CardHeader title="Record a concern" /><CardBody><ReportForm orgId={org.id} /></CardBody></Card>}
      {canAdmin ? (
        q.isLoading ? <LoadingBlock rows={4} /> : q.error || !q.data ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
          <>
            <p className="text-sm text-slate-600">Safeguarding lead: <span className="font-medium">{q.data.lead.name ?? 'not set'}</span>{q.data.lead.phone && ` · ${q.data.lead.phone}`}</p>
            <div className="space-y-4">{q.data.concerns.length ? q.data.concerns.map((c) => <ConcernCard key={c.id} c={c} onUpdate={() => setEditing(c)} />) : <p className="text-sm text-slate-500">No concerns recorded.</p>}</div>
          </>
        )
      ) : <p className="flex items-center gap-2 text-sm text-slate-500"><Lock className="h-4 w-4" /> Only school admins and the safeguarding lead can see recorded concerns.</p>}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Update ${editing.code}` : ''}>
        {editing && <ConcernUpdate concern={editing} path={`/schools/${org.id}/safeguarding/${editing.id}`} invalidate={['school', org.id]} onDone={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

'use client';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { PhoneCall, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Notice, Select, Textarea } from '@hnw/ui';
import { SAFEGUARDING_CATEGORIES, SAFEGUARDING_CATEGORY_LABEL, SAFEGUARDING_HELP, SAFETY_TOPICS, type SafeguardingCategory } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { useMe } from '@/lib/session';
import { useChildren } from '@/lib/bsquare';
import { BsqContentPage } from '@/components/bsquare-ui';
import { LinkButton } from '@/components/link-button';

function ConcernForm() {
  const kids = useChildren();
  const schools = [...new Map((kids.data?.children ?? []).flatMap((c) => c.schools).map((s) => [s.orgId, s])).values()];
  const [f, setF] = useState({ category: 'BULLYING' as SafeguardingCategory, description: '', immediateDanger: false, schoolEnrolment: '' });
  const m = useMutation({
    mutationFn: () => {
      const orgId = schools.find((s) => s.enrolmentId === f.schoolEnrolment)?.orgId;
      return api<{ code: string }>('/bsq/safeguarding', { method: 'POST', body: { category: f.category, description: f.description, immediateDanger: f.immediateDanger, ...(orgId ? { schoolOrgId: orgId } : {}) } });
    },
  });
  if (m.data) return <Notice tone="success" title={`Concern ${m.data.code} received`}>HNW’s safeguarding team has been told{f.schoolEnrolment ? ', and so has the school’s safeguarding lead' : ''}. If a child is in danger now, call 112.</Notice>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="What is it about?" htmlFor="cat"><Select id="cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as SafeguardingCategory })}>{SAFEGUARDING_CATEGORIES.map((c) => <option key={c} value={c}>{SAFEGUARDING_CATEGORY_LABEL[c]}</option>)}</Select></Field>
      {schools.length > 0 && <Field label="Tell a school too (optional)" htmlFor="sch"><Select id="sch" value={f.schoolEnrolment} onChange={(e) => setF({ ...f, schoolEnrolment: e.target.value })}><option value="">Only HNW</option>{schools.map((s) => <option key={s.enrolmentId} value={s.enrolmentId}>{s.school}</option>)}</Select></Field>}
      <Field label="What happened?" htmlFor="desc" hint="Facts you know: when, where, who. Don’t question the child in detail; listen and reassure."><Textarea id="desc" rows={5} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} minLength={10} maxLength={3000} required /></Field>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.immediateDanger} onChange={(e) => setF({ ...f, immediateDanger: e.target.checked })} /> A child may be in danger right now</label>
      {f.immediateDanger && <Notice tone="danger" title="Call 112 now">Don’t wait for a reply here. Call 112 first, then send this.</Notice>}
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="danger" loading={m.isPending}><ShieldAlert className="h-4 w-4" /> Report concern</Button>
    </form>
  );
}

export default function SafetyPage() {
  const me = useMe();
  return (
    <BsqContentPage title="Safety education" description="Simple ways to keep children safe at home, outside and online.">
      <Notice tone="warning" title="Help, any time"><span className="inline-flex items-center gap-1"><PhoneCall className="h-4 w-4" aria-hidden /> {SAFEGUARDING_HELP}</span></Notice>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {SAFETY_TOPICS.map((t) => (
          <Card key={t.slug} id={t.slug}><CardBody className="space-y-2"><h2 className="flex items-center gap-2 font-semibold text-navy"><ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden />{t.title}</h2><p className="text-sm text-slate-600">{t.text}</p></CardBody></Card>
        ))}
      </div>
      <Card id="report">
        <CardHeader title="Report a concern about a child" description="Seen only by HNW’s safeguarding team and, if you choose, the school’s safeguarding lead. Details are encrypted." />
        <CardBody>{me.data ? <ConcernForm /> : <div className="space-y-3 text-sm text-slate-600"><p>Sign in to report a concern so the team can reach you. You can also call Childline on 1098 at any time.</p><LinkButton href="/login?next=/bsquare/safety-education%23report" size="sm">Sign in</LinkButton></div>}</CardBody>
      </Card>
    </BsqContentPage>
  );
}

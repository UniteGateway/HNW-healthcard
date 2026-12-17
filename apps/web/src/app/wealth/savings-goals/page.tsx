'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Target, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Stat } from '@hnw/ui';
import { GOAL_KINDS, GOAL_KIND_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { WealthPage, inr, inrShort, toPaise } from '@/components/wealth-ui';

interface Goal { id: string; name: string; kind: keyof typeof GOAL_KIND_LABEL; targetPaise: number; savedPaise: number; targetDate: string; status: string; pct: number; monthlyPaise: number }

function AddGoal() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', kind: 'EMERGENCY_FUND', target: '', saved: '0', targetDate: '' });
  const m = useMutation({
    mutationFn: () => api('/wealth/goals', { method: 'POST', body: { name: f.name, kind: f.kind, targetPaise: toPaise(f.target), savedPaise: toPaise(f.saved || '0'), targetDate: f.targetDate } }),
    onSuccess: () => { setOpen(false); setF({ name: '', kind: 'EMERGENCY_FUND', target: '', saved: '0', targetDate: '' }); qc.invalidateQueries({ queryKey: ['wealth'] }); },
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <Button variant="accent" onClick={() => { m.reset(); setOpen(true); }}><Plus className="h-4 w-4" /> New goal</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="New savings goal" footer={<Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save goal</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="gn" className="sm:col-span-2"><Input id="gn" value={f.name} onChange={set('name')} placeholder="e.g. Six months of expenses" /></Field>
          <Field label="Type" htmlFor="gk"><Select id="gk" value={f.kind} onChange={set('kind')}>{GOAL_KINDS.map((k) => <option key={k} value={k}>{GOAL_KIND_LABEL[k]}</option>)}</Select></Field>
          <Field label="Target date" htmlFor="gd"><Input id="gd" type="date" value={f.targetDate} onChange={set('targetDate')} /></Field>
          <Field label="Target (₹)" htmlFor="gt"><Input id="gt" inputMode="numeric" value={f.target} onChange={set('target')} /></Field>
          <Field label="Saved so far (₹)" htmlFor="gs"><Input id="gs" inputMode="numeric" value={f.saved} onChange={set('saved')} /></Field>
        </div>
        <p className="mt-3 text-xs text-slate-500">A goal is a plan you track here. HNW never holds your money — you save in your own bank.</p>
        {m.error && <Notice tone="danger" className="mt-3">{(m.error as ApiError).message}</Notice>}
      </Modal>
    </>
  );
}

function GoalCard({ g }: { g: Goal }) {
  const qc = useQueryClient();
  const [saved, setSaved] = useState(String(g.savedPaise / 100));
  const upd = useMutation({ mutationFn: () => api(`/wealth/goals/${g.id}`, { method: 'PATCH', body: { savedPaise: toPaise(saved) } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }) });
  const del = useMutation({ mutationFn: () => api(`/wealth/goals/${g.id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }) });
  return (
    <Card><CardBody className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div><Badge tone="gold">{GOAL_KIND_LABEL[g.kind]}</Badge><p className="mt-2 text-lg font-semibold text-navy">{g.name}</p><p className="text-sm text-slate-500">By {fmtDate(g.targetDate)}</p></div>
        {g.status === 'ACHIEVED' ? <Badge tone="success">Reached</Badge> : <p className="text-right text-2xl font-bold text-navy">{g.pct}%</p>}
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-navy-50" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.name} progress`}><div className="h-full rounded-full bg-orange" style={{ width: `${g.pct}%` }} /></div>
      <p className="text-sm text-slate-600">{inr(g.savedPaise)} of {inr(g.targetPaise)}{g.status !== 'ACHIEVED' && g.monthlyPaise > 0 && <> · about <span className="font-semibold text-navy">{inr(g.monthlyPaise)}</span> a month to get there</>}</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); upd.mutate(); }}>
        <Field label="Saved now (₹)" htmlFor={`s${g.id}`}><Input id={`s${g.id}`} inputMode="numeric" value={saved} onChange={(e) => setSaved(e.target.value)} className="w-36" /></Field>
        <Button type="submit" size="sm" variant="secondary" loading={upd.isPending}>Update</Button>
        <Button type="button" size="sm" variant="ghost" aria-label={`Delete ${g.name}`} onClick={() => { if (confirm('Delete this goal?')) del.mutate(); }}><Trash2 className="h-4 w-4" /></Button>
      </form>
    </CardBody></Card>
  );
}

export default function Goals() {
  const q = useQuery({ queryKey: ['wealth', 'goals'], queryFn: () => api<Goal[]>('/wealth/goals') });
  const gs = q.data ?? [];
  return (
    <WealthPage title="Savings goals" description="Plan for an emergency fund, health costs, education and more." actions={<AddGoal />}>
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} /> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Goals" value={gs.length} />
            <Stat label="Saved" value={inrShort(gs.reduce((s, g) => s + g.savedPaise, 0))} />
            <Stat label="Target" value={inrShort(gs.reduce((s, g) => s + g.targetPaise, 0))} />
          </div>
          {!gs.length ? <EmptyState icon={<Target className="h-8 w-8" />} title="No goals yet" description="Most people start with an emergency fund of 3–6 months of expenses." /> : <div className="grid gap-4 md:grid-cols-2">{gs.map((g) => <GoalCard key={g.id} g={g} />)}</div>}
        </div>
      )}
    </WealthPage>
  );
}

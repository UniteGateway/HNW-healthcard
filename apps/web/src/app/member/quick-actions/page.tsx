'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, LoadingBlock, Notice, cn } from '@hnw/ui';
import { QUICK_ACTIONS, type QuickActionCode } from '@hnw/validation';
import { api } from '@/lib/api';
import { ACTION_ICON, MemberPage, QuickActionTile } from '@/components/member-ui';
import type { Prefs } from '@/lib/member';

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['prefs'], queryFn: () => api<Prefs>('/me/preferences') });
  const [sel, setSel] = useState<QuickActionCode[]>([]);
  useEffect(() => { if (q.data) setSel(q.data.quickActions); }, [q.data]);
  const m = useMutation({ mutationFn: () => api<Prefs>('/me/preferences/quick-actions', { method: 'PATCH', body: { actions: sel } }), onSuccess: (d) => qc.setQueryData(['prefs'], d) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const toggle = (c: QuickActionCode) => setSel(sel.includes(c) ? sel.filter((x) => x !== c) : sel.length >= 8 ? sel : [...sel, c]);
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Preview" />
        <CardBody>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{sel.map((c) => { const a = QUICK_ACTIONS.find((x) => x.code === c)!; return <QuickActionTile key={c} href={a.href} label={a.label} icon={a.icon} />; })}</div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={`Choose up to 8 (${sel.length} chosen)`} />
        <CardBody>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {QUICK_ACTIONS.map((a) => {
              const on = sel.includes(a.code); const Icon = ACTION_ICON[a.icon];
              return (
                <button key={a.code} type="button" aria-pressed={on} onClick={() => toggle(a.code)} disabled={!on && sel.length >= 8}
                  className={cn('flex items-center gap-3 rounded-xl border p-3 text-left text-sm transition disabled:opacity-50', on ? 'border-orange bg-orange-50' : 'border-navy-100 hover:border-navy-200')}>
                  <Icon className="h-5 w-5 text-navy" /><span className="flex-1 font-medium text-navy">{a.label}</span>{on && <Check className="h-4 w-4 text-orange" />}
                </button>
              );
            })}
          </div>
          {m.isSuccess && <Notice tone="success" className="mt-4">Saved. Your home screen now shows these.</Notice>}
          {m.error && <Notice tone="danger" className="mt-4">{(m.error as Error).message}</Notice>}
          <Button variant="accent" className="mt-4" loading={m.isPending} disabled={sel.length === 0} onClick={() => m.mutate()}>Save quick actions</Button>
        </CardBody>
      </Card>
    </div>
  );
}

export default function QuickActionsPage() {
  return <MemberPage title="Quick actions" description="Pick the shortcuts that appear on your home screen.">{() => <Inner />}</MemberPage>;
}

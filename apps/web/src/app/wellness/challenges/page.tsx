'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Award, Users } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { WellPage, WellSafety, useData } from '@/components/wellness-ui';

interface Ch { id: string; title: string; description: string; metricLabel: string; target: number; startsOn: string; endsOn: string; isDemo: boolean; participants: number; joined: boolean; progress: number | null; completed: boolean }

function Body() {
  const qc = useQueryClient();
  const q = useData<Ch[]>('/wellness/challenges');
  const act = useMutation({ mutationFn: ({ id, join }: { id: string; join: boolean }) => api(`/wellness/challenges/${id}/${join ? 'join' : 'leave'}`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState title="No challenges right now" description="New challenges start every month." />;
  return (
    <div className="space-y-4">
      {act.error && <Notice tone="warning">{(act.error as ApiError).message}</Notice>}
      <div className="grid gap-4 md:grid-cols-2">
        {q.data!.map((c) => {
          const pct = c.progress != null ? Math.min(100, Math.round((c.progress / c.target) * 100)) : 0;
          return (
            <Card key={c.id} className={c.completed ? 'ring-2 ring-amber-300' : ''}><CardBody className="space-y-3">
              <div className="flex items-start justify-between gap-2"><h2 className="font-semibold text-navy">{c.title}</h2>{c.completed ? <Badge tone="gold"><Award className="mr-1 h-3.5 w-3.5" />Badge earned</Badge> : c.joined && <Badge tone="success">Joined</Badge>}</div>
              <p className="text-sm text-slate-600">{c.description}</p>
              <p className="flex items-center gap-3 text-xs text-slate-500"><span>{fmtDate(c.startsOn)} – {fmtDate(c.endsOn)}</span><span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{c.participants}</span></p>
              {c.joined && (
                <div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${c.title} progress`}><div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} /></div>
                  <p className="mt-1 text-sm text-slate-700">{c.progress!.toLocaleString('en-IN')} of {c.target.toLocaleString('en-IN')} {c.metricLabel}</p>
                </div>
              )}
              <Button size="sm" variant={c.joined ? 'ghost' : 'accent'} onClick={() => act.mutate({ id: c.id, join: !c.joined })} loading={act.isPending && act.variables?.id === c.id}>{c.joined ? 'Leave' : 'Join challenge'}</Button>
            </CardBody></Card>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">Challenges are for fun and motivation: badges only, no cash prizes or rankings. Progress comes from your own logs and connected devices.</p>
    </div>
  );
}

export default function Challenges() {
  return <WellPage title="Challenges" description="Join a challenge and track progress automatically from your logs."><Body /><WellSafety /></WellPage>;
}

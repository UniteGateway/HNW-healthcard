'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Copy, KeyRound, Stethoscope, Video, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, LoadingBlock, Notice } from '@hnw/ui';
import { EXPERT_TYPES } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useChildPart, type ChildView } from '@/lib/bsquare';
import { BsqPage, ConsentGate } from '@/components/bsquare-ui';
import { LinkButton } from '@/components/link-button';

interface Share { id: string; expiresAt: string; revokedAt: string | null; viewCount: number; createdAt: string; active: boolean }

function Shares({ child }: { child: ChildView }) {
  const qc = useQueryClient();
  const q = useChildPart<{ shares: Share[] }>(child.id, 'shares');
  const create = useMutation({ mutationFn: () => api<{ code: string; expiresAt: string }>(`/bsq/children/${child.id}/shares`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bsq', 'shares'] }) });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/bsq/children/${child.id}/shares/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bsq', 'shares'] }) });
  return (
    <Card>
      <CardHeader title="Share records with a doctor" description="Create a one-time code and read it out at the consultation. Only a verified HNW professional can open it, for 48 hours." />
      <CardBody className="space-y-4">
        <ConsentGate child={child} purpose="EXPERT_SHARING">
          <Button variant="accent" onClick={() => create.mutate()} loading={create.isPending}><KeyRound className="h-4 w-4" /> Create share code</Button>
          {create.data && (
            <div className="mt-3 rounded-2xl bg-navy p-4 text-white">
              <p className="text-xs uppercase tracking-wider text-white/60">Share code — shown once</p>
              <p className="mt-1 flex items-center gap-3 font-mono text-3xl font-bold tracking-[0.25em]">{create.data.code}<button aria-label="Copy code" onClick={() => navigator.clipboard?.writeText(create.data!.code)} className="rounded-full p-1.5 hover:bg-white/10"><Copy className="h-4 w-4" /></button></p>
              <p className="mt-1 text-sm text-white/70">Valid until {fmtDateTime(create.data.expiresAt)}. You’ll be told each time it’s opened.</p>
            </div>
          )}
          {create.error && <Notice tone="danger" className="mt-3">{(create.error as ApiError).message}</Notice>}
        </ConsentGate>
        {q.isLoading ? <LoadingBlock rows={2} /> : q.data?.shares.length ? (
          <ul className="divide-y divide-navy-50 text-sm">{q.data.shares.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span>Created {fmtDateTime(s.createdAt)} · opened {s.viewCount} {s.viewCount === 1 ? 'time' : 'times'}</span>
              <span className="flex items-center gap-2">{s.active ? <Badge tone="success">Active until {fmtDateTime(s.expiresAt)}</Badge> : <Badge tone="neutral">{s.revokedAt ? 'Cancelled' : 'Expired'}</Badge>}{s.active && <Button size="sm" variant="ghost" onClick={() => revoke.mutate(s.id)} loading={revoke.isPending && revoke.variables === s.id}><XCircle className="h-4 w-4" /> Cancel</Button>}</span>
            </li>
          ))}</ul>
        ) : <p className="text-sm text-slate-500">No codes yet.</p>}
      </CardBody>
    </Card>
  );
}

export default function ExpertPage() {
  return (
    <BsqPage title="Book a child expert" description="Paediatricians, dentists, eye, ENT and child mental-health specialists in HNW’s network.">
      {(c) => c && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {EXPERT_TYPES.map((t) => (
              <Card key={t.code}><CardBody className="space-y-3">
                <p className="flex items-center gap-2 font-semibold text-navy"><Stethoscope className="h-4 w-4 text-sky-600" aria-hidden />{t.label}</p>
                <div className="flex flex-wrap gap-2">
                  <LinkButton size="sm" variant="secondary" href={`/hospitals?specialty=${t.specialty}`}><Building2 className="h-4 w-4" /> Clinic visit</LinkButton>
                  <LinkButton size="sm" variant="ghost" href={`/telemedicine/available-doctors?specialty=${t.specialty}`}><Video className="h-4 w-4" /> Online</LinkButton>
                </div>
              </CardBody></Card>
            ))}
          </div>
          <Notice tone="info">Book in {c.firstName}’s name as the patient. Children under 18 always consult with a parent or guardian present.</Notice>
          <Shares child={c} />
        </div>
      )}
    </BsqPage>
  );
}

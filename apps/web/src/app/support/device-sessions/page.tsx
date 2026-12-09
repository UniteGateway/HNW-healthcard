'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, Smartphone } from 'lucide-react';
import { Badge, Button, Card, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { ago, fmtDateTime } from '@/lib/format';

interface S { id: string; userAgent: string | null; createdAt: string; lastSeenAt: string }

const describe = (ua: string | null) => {
  if (!ua) return { name: 'Unknown device', mobile: false };
  const mobile = /Mobile|Android|iPhone/i.test(ua);
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) && !mobile ? 'macOS' : /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : 'Unknown OS';
  return { name: `${browser} on ${os}`, mobile };
};

function Sessions() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['sessions'], queryFn: () => api<S[]>('/me/sessions') });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/me/sessions/${id}/revoke`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const latest = q.data!.reduce<S | null>((a, s) => (!a || s.lastSeenAt > a.lastSeenAt ? s : a), null);
  return (
    <div className="space-y-3">
      {q.data!.map((s) => {
        const d = describe(s.userAgent);
        const current = s.id === latest?.id;
        return (
          <Card key={s.id} className="flex flex-wrap items-center gap-4 p-4">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-navy-50 text-navy">{d.mobile ? <Smartphone className="h-5 w-5" /> : <Laptop className="h-5 w-5" />}</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-navy">{d.name} {current && <Badge tone="success">Most recent</Badge>}</p>
              <p className="text-xs text-slate-500">Signed in {fmtDateTime(s.createdAt)} · last active {ago(s.lastSeenAt)}</p>
            </div>
            <Button size="sm" variant="secondary" loading={revoke.isPending && revoke.variables === s.id} onClick={() => revoke.mutate(s.id)}>Sign out</Button>
          </Card>
        );
      })}
      {revoke.error && <Notice tone="danger">{(revoke.error as Error).message}</Notice>}
      <p className="text-xs text-slate-500">Signing out a device ends that session immediately. If you do not recognise a device, sign it out and change your password.</p>
    </div>
  );
}

export default function DeviceSessionsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Security</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Devices & sessions</h1>
      <RequireAuth>{() => <Sessions />}</RequireAuth>
    </div>
  );
}

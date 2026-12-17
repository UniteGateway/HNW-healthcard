'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Watch } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Modal, Notice } from '@hnw/ui';
import { WEARABLE_LABEL, WEARABLE_PROVIDERS, WEARABLE_SCOPES, type WearableProvider } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { WellPage, WellSafety, useData } from '@/components/wellness-ui';

interface Link { id: string; provider: WearableProvider; scopes: string[]; status: string; lastSyncAt: string | null; connectedAt: string }
const SCOPE_LABEL: Record<string, string> = { STEPS: 'Steps', ACTIVITY: 'Workouts', SLEEP: 'Sleep', HEART_RATE: 'Heart rate' };

function Connect({ provider, onClose }: { provider: WearableProvider; onClose: () => void }) {
  const qc = useQueryClient();
  const [scopes, setScopes] = useState<string[]>(['STEPS', 'SLEEP']); const [ok, setOk] = useState(false);
  const m = useMutation({ mutationFn: () => api('/wellness/wearables', { method: 'POST', body: { provider, scopes, consent: ok } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['well'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title={`Connect ${WEARABLE_LABEL[provider]}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" disabled={!ok || !scopes.length} loading={m.isPending} onClick={() => m.mutate()}>Connect</Button></>}>
      <div className="space-y-4">
        <fieldset><legend className="text-sm font-medium text-slate-800">What may HNW read?</legend>
          <div className="mt-2 space-y-2">{WEARABLE_SCOPES.map((s) => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} /> {SCOPE_LABEL[s]}</label>)}</div>
        </fieldset>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-1" /><span>I agree that HNW may read the data I selected from this device to show in my wellness dashboard. It stays private to me, and I can disconnect and delete it at any time.</span></label>
        {m.error && <Notice tone="warning">{(m.error as ApiError).message}</Notice>}
      </div>
    </Modal>
  );
}

function Body() {
  const qc = useQueryClient();
  const q = useData<Link[]>('/wellness/wearables');
  const [pick, setPick] = useState<WearableProvider | null>(null);
  const sync = useMutation({ mutationFn: (id: string) => api<{ workouts: number; nights: number }>(`/wellness/wearables/${id}/sync`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  const off = useMutation({ mutationFn: ({ id, removeData }: { id: string; removeData: boolean }) => api(`/wellness/wearables/${id}/disconnect`, { method: 'POST', body: { removeData } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const byProvider = (p: WearableProvider) => q.data!.find((l) => l.provider === p && l.status === 'CONNECTED');
  return (
    <div className="space-y-6">
      <Notice tone="info" title="Test mode">Real device connections (Health Connect, Apple Health, Fitbit, Garmin) will be switched on once each integration is approved. The test device imports a week of clearly labelled sample readings so you can see how it works.</Notice>
      {sync.data && <Notice tone="success">Imported {sync.data.workouts} days of activity and {sync.data.nights} nights of sleep (sample data).</Notice>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {WEARABLE_PROVIDERS.map((p) => {
          const l = byProvider(p); const live = p === 'TEST_DEVICE';
          return (
            <Card key={p}><CardBody className="flex h-full flex-col gap-3">
              <p className="flex items-center justify-between"><span className="flex items-center gap-2 font-semibold text-navy"><Watch className="h-5 w-5 text-emerald-600" />{WEARABLE_LABEL[p]}</span>{l ? <Badge tone="success">Connected</Badge> : !live && <Badge tone="neutral">Coming soon</Badge>}</p>
              {l ? (
                <>
                  <p className="text-sm text-slate-600">Reads: {l.scopes.map((s) => SCOPE_LABEL[s]).join(', ')}</p>
                  <p className="text-xs text-slate-500">{l.lastSyncAt ? `Last synced ${fmtDateTime(l.lastSyncAt)}` : 'Not synced yet'}</p>
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Button size="sm" variant="primary" loading={sync.isPending} onClick={() => sync.mutate(l.id)}><RefreshCw className="h-4 w-4" /> Sync now</Button>
                    <Button size="sm" variant="ghost" onClick={() => off.mutate({ id: l.id, removeData: true })}>Disconnect & delete data</Button>
                  </div>
                </>
              ) : <Button className="mt-auto" size="sm" variant={live ? 'accent' : 'secondary'} disabled={!live} onClick={() => setPick(p)}>{live ? 'Connect' : 'Not available yet'}</Button>}
            </CardBody></Card>
          );
        })}
      </div>
      {pick && <Connect provider={pick} onClose={() => setPick(null)} />}
    </div>
  );
}

export default function Wearables() {
  return <WellPage title="Wearables" description="Bring steps, workouts and sleep from your watch or phone — only with your permission."><Body /><WellSafety /></WellPage>;
}

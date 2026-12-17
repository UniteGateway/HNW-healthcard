'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileJson } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader } from '@hnw/ui';
import { EXPORT_LINK_DAYS } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { fmtBytes } from '@/lib/labs';

interface Exp { id: string; sizeBytes: number; createdAt: string; expiresAt: string; available: boolean }

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['exports'], queryFn: () => api<Exp[]>('/me/exports') });
  const m = useMutation({ mutationFn: () => api<Exp>('/me/exports', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['exports'] }) });
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Make a new copy" description="One JSON file with your profile, consents, memberships, payments, appointments, consultations, prescriptions, lab results, vault list, shares, access log and support messages." />
        <CardBody className="space-y-3">
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>Encrypted health details are shown decrypted, so keep the file safe.</li>
            <li>Files in your medical vault are listed; download them from the vault.</li>
            <li>The download is available for {EXPORT_LINK_DAYS} days.</li>
          </ul>
          {m.error && <Notice tone="warning">{(m.error as Error).message}</Notice>}
          <Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}><FileJson className="h-4 w-4" /> Prepare my data</Button>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Your exports" />
        <CardBody className="space-y-2">
          {q.isLoading ? <LoadingBlock rows={2} /> : q.error ? <ErrorState error={q.error} /> : q.data!.length === 0 ? <p className="text-sm text-slate-500">No exports yet.</p> : q.data!.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-navy-100 p-3 text-sm">
              <span><span className="font-medium text-navy">{fmtDateTime(e.createdAt)}</span> · {fmtBytes(e.sizeBytes)} <span className="block text-xs text-slate-500">{e.available ? `Available until ${fmtDateTime(e.expiresAt)}` : 'Expired'}</span></span>
              {e.available ? <a href={`/api/me/exports/${e.id}/file`} className="inline-flex items-center gap-1 rounded-full bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"><Download className="h-4 w-4" /> Download</a> : <Badge tone="neutral">Expired</Badge>}
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}

export default function DataExport() {
  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Privacy" title="Download my data" description="Your right to a copy of the personal data HNW holds about you." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

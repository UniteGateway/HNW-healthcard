'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, Eye, FileText, Share2, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Modal, Notice, buttonClass } from '@hnw/ui';
import { RECORD_KIND_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { fmtBytes, type VaultRecordDetail } from '@/lib/labs';

function Inner({ id }: { id: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const q = useQuery({ queryKey: ['records', 'one', id], queryFn: () => api<VaultRecordDetail>(`/records/${id}`) });
  const [del, setDel] = useState(false);
  const remove = useMutation({ mutationFn: () => api(`/records/${id}`, { method: 'DELETE' }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['records'] }); router.push('/diagnostics/records'); } });
  const revoke = useMutation({ mutationFn: (sid: string) => api(`/records/shares/${sid}/revoke`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['records'] }) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data!;
  return (
    <div className="space-y-6">
      <Link href="/diagnostics/records" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy"><ArrowLeft className="h-4 w-4" /> Medical vault</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">{r.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600"><Badge tone="info">{RECORD_KIND_LABEL[r.kind]}</Badge>{fmtDate(r.recordDate)}{r.provider && ` · ${r.provider}`}{r.isDemo && <Badge>Sample</Badge>}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {r.labBookingId && <Link href={`/diagnostics/reports/${r.labBookingId}`} className={buttonClass({ variant: 'secondary', size: 'sm' })}><FileText className="h-4 w-4" /> Open report</Link>}
          {r.file && <a href={`/api/records/${r.id}/file`} target="_blank" rel="noreferrer" className={buttonClass({ variant: 'secondary', size: 'sm' })}><Download className="h-4 w-4" /> {r.file.name} · {fmtBytes(r.file.sizeBytes)}</a>}
          <Link href={`/diagnostics/records/share?record=${r.id}`} className={buttonClass({ variant: 'accent', size: 'sm' })}><Share2 className="h-4 w-4" /> Share</Link>
        </div>
      </div>
      {r.notes && <Card><CardHeader title="Notes" /><CardBody><p className="whitespace-pre-wrap text-sm text-slate-700">{r.notes}</p></CardBody></Card>}
      <Card>
        <CardHeader title="Shared with" />
        <CardBody className="space-y-2">
          {r.shares.length === 0 ? <p className="text-sm text-slate-500">Not shared with anyone.</p> : r.shares.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-soft p-3 text-sm">
              <span><span className="font-semibold text-navy">{s.doctor}</span>{s.specialty && ` · ${s.specialty}`} · {s.active ? `until ${fmtDate(s.expiresAt)}` : s.revokedAt ? 'access removed' : 'expired'}</span>
              {s.active && <Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => revoke.mutate(s.id)}>Remove access</Button>}
            </div>
          ))}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Access log" description="Every time someone other than you opened this record." />
        <CardBody>
          {r.accesses.length === 0 ? <p className="text-sm text-slate-500">No one else has opened this record.</p> : (
            <ul className="space-y-2 text-sm">{r.accesses.map((a, i) => <li key={i} className="flex items-center gap-2"><Eye className="h-4 w-4 text-slate-400" /><span className="font-medium text-navy">{a.viewer}</span><span className="text-slate-500">{a.action} · {fmtDateTime(a.at)}</span></li>)}</ul>
          )}
        </CardBody>
      </Card>
      <Button variant="ghost" className="text-rose-700" onClick={() => setDel(true)}><Trash2 className="h-4 w-4" /> Remove from my vault</Button>
      <Modal open={del} onClose={() => setDel(false)} title="Remove this record?" footer={<><Button variant="ghost" onClick={() => setDel(false)}>Keep</Button><Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>Remove</Button></>}>
        <p className="text-sm text-slate-600">It will disappear from your vault and from every share. {r.source === 'HNW_LAB' ? 'The lab keeps its own copy of the report as required by law.' : 'Your uploaded file is deleted.'}</p>
        {remove.error && <Notice tone="danger" className="mt-3">{(remove.error as Error).message}</Notice>}
      </Modal>
    </div>
  );
}
export default function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6"><RequireAuth>{() => <Inner id={id} />}</RequireAuth></div>;
}

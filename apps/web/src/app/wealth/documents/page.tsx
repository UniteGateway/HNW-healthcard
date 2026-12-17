'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleDashed, FileUp, Trash2, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, LoadingBlock, Notice, Select } from '@hnw/ui';
import { APP_STATUS_LABEL, DOC_KINDS, DOC_KIND_LABEL, type DocKind } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { LinkButton } from '@/components/link-button';
import { STATUS_TONE, WealthPage, type Application } from '@/components/wealth-ui';

const readBase64 = (file: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = rej; r.readAsDataURL(file); });

function Upload({ app }: { app: Application }) {
  const qc = useQueryClient();
  const missing = app.requiredDocs.filter((k) => !app.documents?.some((d) => d.kind === k && d.status !== 'REJECTED'));
  const [kind, setKind] = useState<DocKind>((missing[0] as DocKind) ?? 'OTHER');
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState('');
  const m = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Choose a file');
      if (file.size > 5 * 1024 * 1024) throw new Error('Files must be 5 MB or smaller');
      return api(`/wealth/applications/${app.id}/documents`, { method: 'POST', body: { kind, file: { name: file.name, mime: file.type, base64: await readBase64(file) } } });
    },
    onSuccess: () => { setFile(null); setErr(''); qc.invalidateQueries({ queryKey: ['wealth'] }); },
    onError: (e) => setErr((e as ApiError).message),
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Document" htmlFor="k"><Select id="k" value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>{DOC_KINDS.map((k) => <option key={k} value={k}>{DOC_KIND_LABEL[k]}</option>)}</Select></Field>
        <Field label="File (PDF, PNG or JPG, up to 5 MB)" htmlFor="f"><input id="f" type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-navy file:px-4 file:py-2 file:text-white" /></Field>
      </div>
      {kind === 'ADDRESS_PROOF' && <p className="text-xs text-slate-500">If you use Aadhaar, upload a masked copy that shows only the last 4 digits.</p>}
      {err && <Notice tone="danger">{err}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending} disabled={!file}><FileUp className="h-4 w-4" /> Upload</Button>
    </form>
  );
}

function Body() {
  const id = useSearchParams().get('id') ?? '';
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['wealth', 'app', id], queryFn: () => api<Application>(`/wealth/applications/${id}`), enabled: !!id });
  const del = useMutation({ mutationFn: (docId: string) => api(`/wealth/documents/${docId}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }) });
  if (!id) return <EmptyState icon={<FileUp className="h-8 w-8" />} title="Choose an application" description={<>Open one from <Link href="/wealth/status" className="underline">My applications</Link>.</>} />;
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  const locked = ['ACCEPTED', 'COMPLETED', 'REJECTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED'].includes(a.status);
  return (
    <div className="space-y-6">
      <Card><CardBody className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs text-slate-500">Application {a.code}</p><p className="text-lg font-semibold text-navy">{a.product.name}</p><p className="text-sm text-slate-600">{a.product.partner.name}</p></div>
        <div className="flex items-center gap-2"><Badge tone={STATUS_TONE[a.status]}>{APP_STATUS_LABEL[a.status as keyof typeof APP_STATUS_LABEL]}</Badge><LinkButton href={`/wealth/status?id=${a.id}`} variant="secondary" size="sm">Track</LinkButton></div>
      </CardBody></Card>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader title="Checklist" description={`What ${a.product.partner.name} needs`} />
          <CardBody>
            {a.requiredDocs.length === 0 ? <p className="text-sm text-slate-500">No documents needed.</p> : (
              <ul className="space-y-2">{a.requiredDocs.map((k) => {
                const d = a.documents?.filter((x) => x.kind === k).at(-1);
                const icon = !d ? <CircleDashed className="h-5 w-5 text-slate-300" /> : d.status === 'REJECTED' ? <XCircle className="h-5 w-5 text-rose-500" /> : <CheckCircle2 className={d.status === 'ACCEPTED' ? 'h-5 w-5 text-emerald-600' : 'h-5 w-5 text-sky-500'} />;
                return <li key={k} className="flex gap-2 text-sm">{icon}<span>{DOC_KIND_LABEL[k as DocKind]}<span className="block text-xs text-slate-500">{!d ? 'Not uploaded' : d.status === 'UPLOADED' ? 'Uploaded — waiting for review' : d.status === 'ACCEPTED' ? 'Accepted' : `Not accepted${d.note ? `: ${d.note}` : ''}`}</span></span></li>;
              })}</ul>
            )}
          </CardBody>
        </Card>
        <div className="space-y-6">
          {!locked && <Card><CardHeader title="Upload a document" description="Files are encrypted and shared only with this partner." /><CardBody><Upload app={a} /></CardBody></Card>}
          <Card>
            <CardHeader title="Uploaded" />
            <CardBody>
              {!a.documents?.length ? <p className="text-sm text-slate-500">Nothing uploaded yet.</p> : (
                <ul className="divide-y divide-navy-50">{a.documents.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span><a href={`/api/wealth/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="font-medium text-navy hover:underline">{DOC_KIND_LABEL[d.kind as DocKind]}</a><span className="block text-xs text-slate-500">{fmtDate(d.createdAt)}{d.note ? ` · ${d.note}` : ''}</span></span>
                    <span className="flex items-center gap-2"><Badge tone={d.status === 'ACCEPTED' ? 'success' : d.status === 'REJECTED' ? 'danger' : 'info'}>{d.status === 'UPLOADED' ? 'In review' : d.status === 'ACCEPTED' ? 'Accepted' : 'Not accepted'}</Badge>
                      {!locked && d.status !== 'ACCEPTED' && <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => del.mutate(d.id)}><Trash2 className="h-4 w-4" /></Button>}</span>
                  </li>
                ))}</ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function Documents() {
  return <WealthPage title="Documents" description="Upload KYC and income papers for your application."><Suspense fallback={<LoadingBlock rows={4} />}><Body /></Suspense></WealthPage>;
}

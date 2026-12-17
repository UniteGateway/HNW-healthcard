'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, Upload } from 'lucide-react';
import { Button, Card, CardBody, Field, Input, LoadingBlock, Notice, PageHeader, Select, Textarea } from '@hnw/ui';
import { MAX_UPLOAD_BYTES, RECORD_KINDS, RECORD_KIND_LABEL, UPLOAD_MIME, type RecordKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fileToUpload, fmtBytes, type VaultRecord } from '@/lib/labs';

function Form() {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const [f, setF] = useState({ kind: (sp.get('kind') as RecordKind) || 'LAB_REPORT', title: '', recordDate: new Date().toISOString().slice(0, 10), provider: '', notes: '' });
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState('');
  const up = useMutation({
    mutationFn: async () => api<VaultRecord>('/records', { body: { ...f, provider: f.provider || undefined, notes: f.notes || undefined, file: file ? await fileToUpload(file) : undefined } }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['records'] }); router.push(`/diagnostics/records/${r.id}`); },
  });
  const pick = (x: File | null) => {
    setFileErr('');
    if (x && !(UPLOAD_MIME as readonly string[]).includes(x.type)) { setFileErr('Choose a PDF, PNG or JPEG file'); return; }
    if (x && x.size > MAX_UPLOAD_BYTES) { setFileErr('Files can be at most 5 MB'); return; }
    setFile(x);
  };
  const ready = f.title.trim().length >= 2 && f.recordDate && (file || f.notes.trim()) && !fileErr;
  return (
    <Card>
      <CardBody className="grid gap-4 sm:grid-cols-2">
        <Field label="Type of record" htmlFor="k" required><Select id="k" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as RecordKind })}>{RECORD_KINDS.map((k) => <option key={k} value={k}>{RECORD_KIND_LABEL[k]}</option>)}</Select></Field>
        <Field label="Date on the record" htmlFor="d" required><Input id="d" type="date" max={new Date().toISOString().slice(0, 10)} value={f.recordDate} onChange={(e) => setF({ ...f, recordDate: e.target.value })} /></Field>
        <Field label="Title" htmlFor="t" required className="sm:col-span-2"><Input id="t" placeholder="e.g. Blood test March 2026" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Hospital, lab or doctor" htmlFor="p" className="sm:col-span-2"><Input id="p" value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })} /></Field>
        <Field label="Notes" htmlFor="n" hint="Encrypted. Only you and doctors you share with can read them." className="sm:col-span-2"><Textarea id="n" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <div className="sm:col-span-2">
          <label htmlFor="file" className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-navy-100 bg-soft p-8 text-center hover:border-orange-300">
            <Upload className="h-7 w-7 text-orange" />
            <span className="font-semibold text-navy">{file ? `${file.name} · ${fmtBytes(file.size)}` : 'Choose a file'}</span>
            <span className="text-xs text-slate-500">PDF, PNG or JPEG, up to 5 MB</span>
            <input id="file" type="file" accept="application/pdf,image/png,image/jpeg" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
          </label>
          {fileErr && <p className="mt-2 text-sm text-rose-700">{fileErr}</p>}
        </div>
        {up.error && <Notice tone="danger" className="sm:col-span-2">{(up.error as Error).message}</Notice>}
        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
          <p className="flex items-center gap-1.5 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" /> Files are checked and encrypted before they are stored.</p>
          <Button variant="accent" disabled={!ready || up.isPending} onClick={() => up.mutate()}>{up.isPending ? 'Saving…' : 'Save to my vault'}</Button>
        </div>
      </CardBody>
    </Card>
  );
}
export default function UploadRecord() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Medical records" title="Upload a record" description="Add a prescription, report, discharge summary or vaccination record." />
      <Suspense fallback={<LoadingBlock rows={6} />}><RequireAuth>{() => <Form />}</RequireAuth></Suspense>
    </div>
  );
}

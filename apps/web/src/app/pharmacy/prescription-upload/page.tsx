'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Lock, Stethoscope, Trash2, Upload } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice } from '@hnw/ui';
import { MAX_UPLOAD_BYTES, UPLOAD_MIME } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth, type Me } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { fileToUpload, fmtBytes } from '@/lib/labs';
import { useMyRx, RXR_LABEL, type Rx } from '@/lib/pharmacy';
import { PharmacyShell } from '@/components/pharmacy-ui';

function ImportErx() {
  const qc = useQueryClient();
  const router = useRouter();
  const [code, setCode] = useState('');
  const m = useMutation({ mutationFn: () => api<Rx>('/pharmacy/rx/from-erx', { body: { code } }), onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['pharmacy', 'rx'] }); router.push(`/pharmacy/prescription-validation?rx=${r.id}`); } });
  return (
    <Card>
      <CardHeader title="From an HNW doctor" description="Teleconsultation e-prescriptions are in your account. Bring one in with its code." />
      <CardBody className="space-y-3">
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="flex flex-wrap gap-2">
          <Input aria-label="E-prescription code" className="min-w-0 flex-1 uppercase" placeholder="HNW-RX-000000" value={code} onChange={(e) => setCode(e.target.value)} />
          <Button type="submit" variant="accent" disabled={code.trim().length < 5} loading={m.isPending}>Add</Button>
        </form>
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        <p className="flex items-center gap-2 text-sm text-slate-600"><Stethoscope className="h-4 w-4 text-orange" /> No prescription? <Link href="/telemedicine" className="font-semibold text-orange-600 hover:underline">Consult an HNW doctor online</Link></p>
      </CardBody>
    </Card>
  );
}

function UploadForm({ me }: { me: Me }) {
  const qc = useQueryClient();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [f, setF] = useState({ doctorName: '', doctorRegNo: '', issuedOn: new Date().toISOString().slice(0, 10), patientName: me.name });
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState('');
  const up = useMutation({
    mutationFn: async () => api<Rx>('/pharmacy/rx/upload', { body: { ...f, doctorRegNo: f.doctorRegNo || undefined, file: await fileToUpload(file!) } }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['pharmacy', 'rx'] }); router.push(next ?? `/pharmacy/prescription-validation?rx=${r.id}`); },
  });
  const pick = (x: File | null) => {
    setFileErr('');
    if (x && !(UPLOAD_MIME as readonly string[]).includes(x.type)) { setFileErr('Choose a PDF, PNG or JPEG file'); return; }
    if (x && x.size > MAX_UPLOAD_BYTES) { setFileErr('Files can be at most 5 MB'); return; }
    setFile(x);
  };
  const ready = file && f.doctorName.trim().length >= 3 && f.patientName.trim().length >= 2 && f.issuedOn;
  return (
    <Card>
      <CardHeader title="Upload from any doctor" description="A clear photo or PDF of a prescription from a registered medical practitioner." />
      <CardBody className="grid gap-4 sm:grid-cols-2">
        <Field label="Doctor’s name" htmlFor="dn" required><Input id="dn" value={f.doctorName} onChange={(e) => setF({ ...f, doctorName: e.target.value })} placeholder="As written on the prescription" /></Field>
        <Field label="Doctor’s registration no." htmlFor="dr" hint="Usually printed near the signature"><Input id="dr" value={f.doctorRegNo} onChange={(e) => setF({ ...f, doctorRegNo: e.target.value })} /></Field>
        <Field label="Date on the prescription" htmlFor="di" required><Input id="di" type="date" max={new Date().toISOString().slice(0, 10)} value={f.issuedOn} onChange={(e) => setF({ ...f, issuedOn: e.target.value })} /></Field>
        <Field label="Patient name" htmlFor="pn" required><Input id="pn" value={f.patientName} onChange={(e) => setF({ ...f, patientName: e.target.value })} /></Field>
        <div className="sm:col-span-2">
          <label htmlFor="rxfile" className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-navy-100 bg-soft p-8 text-center hover:border-orange-300">
            <Upload className="h-7 w-7 text-orange" />
            <span className="font-medium text-navy">{file ? `${file.name} · ${fmtBytes(file.size)}` : 'Choose a PDF or photo'}</span>
            <span className="text-xs text-slate-500">PDF, PNG or JPEG, up to 5 MB. Make sure the doctor’s name, date, signature and medicines are readable.</span>
          </label>
          <input id="rxfile" type="file" accept="application/pdf,image/png,image/jpeg" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
          {fileErr && <p role="alert" className="mt-1 text-sm text-rose-700">{fileErr}</p>}
        </div>
        {up.error && <Notice tone="danger" className="sm:col-span-2">{(up.error as Error).message}</Notice>}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button variant="accent" disabled={!ready} loading={up.isPending} onClick={() => up.mutate()}>Save prescription</Button>
          <span className="flex items-center gap-1 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" /> Encrypted. Only you, and the pharmacy you order from, can open it.</span>
        </div>
      </CardBody>
    </Card>
  );
}

function MyRxList() {
  const rx = useMyRx(true);
  const qc = useQueryClient();
  const del = useMutation({ mutationFn: (id: string) => api(`/pharmacy/rx/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['pharmacy', 'rx'] }) });
  return (
    <Card>
      <CardHeader title="My prescriptions" />
      <CardBody className="space-y-3">
        {rx.isLoading ? <LoadingBlock rows={3} /> : rx.error ? <ErrorState error={rx.error} onRetry={() => rx.refetch()} /> : !rx.data!.length ? <EmptyState icon={<FileText className="h-8 w-8" />} title="No prescriptions yet" description="Uploaded and HNW prescriptions appear here." /> : rx.data!.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-soft p-4">
            <FileText className="h-5 w-5 shrink-0 text-orange" />
            <Link href={`/pharmacy/prescription-validation?rx=${r.id}`} className="min-w-0 flex-1">
              <span className="block font-semibold text-navy">{r.code} · {r.source === 'HNW_ERX' ? 'HNW e-prescription' : 'Uploaded'}</span>
              <span className="block text-sm text-slate-600">Dr {r.doctorName.replace(/^Dr\.?\s*/i, '')} · {fmtDate(r.issuedOn)} · for {r.patientName}</span>
              {r.orders?.[0] && <span className="text-xs text-slate-500">{r.orders[0].code}: {RXR_LABEL[r.orders[0].rxStatus]}</span>}
            </Link>
            {r.expired ? <Badge tone="neutral">Expired</Badge> : <Badge tone="success">Valid</Badge>}
            <button type="button" aria-label={`Delete ${r.code}`} className="grid h-9 w-9 place-items-center rounded-full text-slate-500 hover:bg-white hover:text-rose-600" onClick={() => confirm('Delete this prescription?') && del.mutate(r.id)}><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        {del.error && <Notice tone="danger">{(del.error as Error).message}</Notice>}
      </CardBody>
    </Card>
  );
}

export default function RxUploadPage() {
  return (
    <PharmacyShell title="Prescriptions" description="Prescription medicines need a valid prescription. Bring in one from an HNW teleconsultation, or upload one from any registered doctor.">
      <RequireAuth>{(me) => (
        <Suspense fallback={<LoadingBlock rows={4} />}>
          <div className="grid gap-6 lg:grid-cols-[1fr_400px] [&>*]:min-w-0">
            <div className="space-y-6"><UploadForm me={me} /><MyRxList /></div>
            <div className="space-y-6">
              <ImportErx />
              <Notice tone="info" title="What the pharmacist checks">The doctor’s name and registration, the date, the patient, and that each medicine and quantity matches. They may call you or decline the prescription — you’re refunded in full if they do.</Notice>
            </div>
          </div>
        </Suspense>
      )}</RequireAuth>
    </PharmacyShell>
  );
}

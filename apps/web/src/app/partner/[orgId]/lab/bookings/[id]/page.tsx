'use client';
import Link from 'next/link';
import { use, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, FileText, FlaskConical, Paperclip, ShieldCheck, Upload, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Textarea } from '@hnw/ui';
import { LAB_SLOT_LABEL, MAX_UPLOAD_BYTES, resultFlag } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, formatINR, humanize } from '@/lib/format';
import { fileToUpload, fmtBytes, type LabBookingDetail, type LabTest } from '@/lib/labs';
import { FlagPill, LabBookingBadge, rangeText, RxBadge, Timeline } from '@/components/lab-ui';
import { useOrg } from '../../../org-context';

export default function LabBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { org } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['lab-booking', id], queryFn: () => api<LabBookingDetail>(`/diagnostics/bookings/${id}`) });
  const cat = useQuery({ queryKey: ['lab', org.id, 'tests'], queryFn: () => api<LabTest[]>(`/orgs/${org.id}/lab/tests`) });
  const [rxReject, setRxReject] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['lab-booking', id] }); qc.invalidateQueries({ queryKey: ['lab', org.id] }); };
  const rx = useMutation({ mutationFn: (b: { decision: 'VERIFIED' | 'REJECTED'; note?: string }) => api(`/lab/bookings/${id}/rx`, { method: 'POST', body: b }), onSuccess: () => { setRxReject(false); setNote(''); setErr(null); refresh(); }, onError: (e: Error) => setErr(e.message) });
  const status = useMutation({ mutationFn: (s: string) => api(`/lab/bookings/${id}/status`, { method: 'POST', body: { status: s } }), onSuccess: () => { setErr(null); refresh(); }, onError: (e: Error) => setErr(e.message) });

  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const b = q.data!;
  if (b.lab.id !== org.id) return <EmptyState title="This booking belongs to another lab" />;
  const p = b.patient;
  const canCollect = b.status === 'BOOKED' && b.rxStatus !== 'PENDING';
  return (
    <div className="space-y-5">
      <Link href={`/partner/${org.id}/lab`} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-navy"><ArrowLeft className="h-4 w-4" /> Today&apos;s bookings</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-sm text-slate-500">{b.code} {b.isDemo && <Badge tone="neutral">Sample data</Badge>}</p>
          <h1 className="text-2xl font-semibold text-navy">{p ? `${p.patientName}, ${p.patientAge} yrs · ${humanize(p.patientSex)}` : 'Booking'}</h1>
          <p className="text-sm text-slate-600">{LAB_SLOT_LABEL[b.kind]} · {fmtDateTime(b.slot.startsAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2"><LabBookingBadge status={b.status} /><RxBadge status={b.rxStatus} />{b.covered && <Badge tone="gold">Member benefit</Badge>}</div>
      </div>
      {err && <Notice tone="danger" title="Couldn't save">{err}</Notice>}

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {b.rxStatus !== 'NOT_REQUIRED' && (
            <Card>
              <CardHeader title="Prescription check" description="Scans and some tests need a valid prescription. Check the doctor, date and the test ordered before doing it." />
              <CardBody className="space-y-3 text-sm">
                {b.rx?.hnwRx && <p><ShieldCheck className="mr-1 inline h-4 w-4 text-green-600" />HNW e-prescription <b>{b.rx.rxCode}</b> by {b.rx.hnwRx.doctor}, issued {fmtDate(b.rx.hnwRx.issuedAt)}, valid until {fmtDate(b.rx.hnwRx.validUntil)}.</p>}
                {b.rxRecord && (
                  <div className="rounded-xl bg-navy-50/60 p-3">
                    <p className="font-medium text-navy"><FileText className="mr-1 inline h-4 w-4" />{b.rxRecord.title} · {fmtDate(b.rxRecord.recordDate)}</p>
                    {b.rxRecord.notes && <p className="mt-1 text-slate-600">{b.rxRecord.notes}</p>}
                    {b.rxRecord.hasFile && b.status !== 'CANCELLED' && <a href={`/api/lab/bookings/${b.id}/rx-file`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-semibold text-orange-600 underline"><Paperclip className="h-4 w-4" /> Open prescription file</a>}
                    <p className="mt-1 text-xs text-slate-500">Opening it is recorded in the member&apos;s access history.</p>
                  </div>
                )}
                {b.rx?.referringDoctor && <p>Referring doctor: <b>{b.rx.referringDoctor}</b></p>}
                {b.rx?.clinicalReason && <p>Reason given: {b.rx.clinicalReason}</p>}
                {b.rxNote && <p className="text-slate-600">Note: {b.rxNote}</p>}
                {b.rxStatus === 'PENDING' && b.status === 'BOOKED' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button onClick={() => rx.mutate({ decision: 'VERIFIED' })} disabled={rx.isPending}><CheckCircle2 className="h-4 w-4" /> Prescription is valid</Button>
                    <Button variant="secondary" onClick={() => setRxReject(true)}><XCircle className="h-4 w-4" /> Not acceptable</Button>
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Tests" description={b.covered ? 'Covered by the member benefit' : `Paid ${formatINR(b.feePaise)}${b.refunded ? ' · refunded' : ''}`} />
            <CardBody className="space-y-2 text-sm">
              {b.tests.map((t) => <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-navy-100 p-3"><span className="font-medium text-navy">{t.name}</span><span className="text-slate-500">{t.fastingHours ? `Fasting ${t.fastingHours} h · ` : ''}Report in about {t.turnaroundHours} h</span></div>)}
              {p && b.kind === 'HOME_COLLECTION' && <p className="pt-1 text-slate-600"><b>Collect at:</b> {p.address}, {p.pincode} · {p.phone}</p>}
              {p?.guardianName && <p className="text-slate-600">Guardian: {p.guardianName}</p>}
            </CardBody>
          </Card>

          {(b.status === 'COLLECTED' || b.status === 'PROCESSING') && <ResultsForm b={b} catalogue={cat.data ?? []} onDone={refresh} />}
          {b.status === 'REPORT_READY' && <Notice tone="success" title="Report released">Released {fmtDateTime(b.reportAt)}. It is in the member&apos;s medical records.</Notice>}
          {b.status === 'CANCELLED' && <Notice tone="info" title="Cancelled">{b.cancelReason}</Notice>}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Next step" />
            <CardBody className="space-y-2">
              {b.status === 'BOOKED' && (
                <>
                  <Button className="w-full" disabled={!canCollect || status.isPending} onClick={() => status.mutate('COLLECTED')}><FlaskConical className="h-4 w-4" /> {b.kind === 'IMAGING' ? 'Scan done' : 'Sample collected'}</Button>
                  {!canCollect && <p className="text-xs text-slate-500">Check the prescription first.</p>}
                  <Button variant="ghost" className="w-full" disabled={!b.canNoShow || status.isPending} onClick={() => status.mutate('NO_SHOW')}>Mark as missed</Button>
                  {!b.canNoShow && <p className="text-xs text-slate-500">You can mark a no-show 60 minutes after the booked time.</p>}
                </>
              )}
              {b.status === 'COLLECTED' && <Button variant="secondary" className="w-full" disabled={status.isPending} onClick={() => status.mutate('PROCESSING')}>Move to processing</Button>}
              {(b.status === 'COLLECTED' || b.status === 'PROCESSING') && <p className="text-sm text-slate-600">Enter and verify the results below, then release the report.</p>}
              {['REPORT_READY', 'CANCELLED', 'NO_SHOW'].includes(b.status) && <p className="text-sm text-slate-600">Nothing more to do.</p>}
            </CardBody>
          </Card>
          <Card><CardHeader title="History" /><CardBody><Timeline events={b.events} status={b.status} /></CardBody></Card>
        </div>
      </div>

      <Modal open={rxReject} onClose={() => setRxReject(false)} title="Prescription not acceptable" footer={<><Button variant="ghost" onClick={() => setRxReject(false)}>Back</Button><Button variant="danger" disabled={note.trim().length < 3 || rx.isPending} onClick={() => rx.mutate({ decision: 'REJECTED', note })}>Cancel booking and refund</Button></>}>
        <p className="mb-3 text-sm text-slate-600">The booking will be cancelled, any payment refunded and the benefit returned. Tell the member what is needed.</p>
        <Field label="Reason for the member" htmlFor="rxnote" required><Textarea id="rxnote" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: the prescription is more than 6 months old." /></Field>
      </Modal>
    </div>
  );
}

function ResultsForm({ b, catalogue, onDone }: { b: LabBookingDetail; catalogue: LabTest[]; onDone: () => void }) {
  const tests = useMemo(() => b.items.map((i) => ({ item: i, test: catalogue.find((t) => t.id === i.testId) })), [b.items, catalogue]);
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [impression, setImpression] = useState('');
  const [verifiedBy, setVerifiedBy] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const release = useMutation({
    mutationFn: async () => api(`/lab/bookings/${b.id}/report`, { method: 'POST', body: {
      results: tests.map(({ item }) => ({ testId: item.testId, values: values[item.testId] ?? {}, remarks: remarks[item.testId] || undefined })),
      impression: impression || undefined, verifiedBy, file: file ? await fileToUpload(file) : undefined,
    } }),
    onSuccess: () => { setConfirm(false); onDone(); },
    onError: (e: Error) => { setConfirm(false); setErr(e.message); },
  });
  const tooBig = !!file && file.size > MAX_UPLOAD_BYTES;
  return (
    <Card>
      <CardHeader title="Results" description="Values are flagged against each test's reference range as you type. Only a qualified person should verify and release." />
      <CardBody className="space-y-5">
        {err && <Notice tone="danger" title="Not released">{err}</Notice>}
        {tests.map(({ item, test }) => (
          <fieldset key={item.id} className="rounded-2xl border border-navy-100 p-4">
            <legend className="px-1 font-semibold text-navy">{item.name}</legend>
            {test?.parameters?.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {test.parameters.map((p) => {
                  const v = values[item.testId]?.[p.key] ?? '';
                  return (
                    <label key={p.key} className="flex items-center gap-2 text-sm">
                      <span className="w-40 shrink-0 text-slate-700">{p.name}<span className="block text-xs text-slate-500">{rangeText(p.low, p.high)} {p.unit ?? ''}</span></span>
                      <Input aria-label={p.name} value={v} onChange={(e) => setValues((s) => ({ ...s, [item.testId]: { ...s[item.testId], [p.key]: e.target.value } }))} className="h-9" />
                      {v && <FlagPill flag={resultFlag(p, v)} />}
                    </label>
                  );
                })}
              </div>
            ) : <p className="text-sm text-slate-500">No numeric values for this test. Write the findings below or attach the signed report.</p>}
            <Textarea aria-label={`Remarks for ${item.name}`} rows={2} className="mt-3" placeholder="Remarks or findings (optional)" value={remarks[item.testId] ?? ''} onChange={(e) => setRemarks((s) => ({ ...s, [item.testId]: e.target.value }))} />
          </fieldset>
        ))}
        <Field label="Overall impression" htmlFor="imp" hint="Optional. For scans, the radiologist's impression."><Textarea id="imp" rows={3} value={impression} onChange={(e) => setImpression(e.target.value)} /></Field>
        <Field label="Signed report (PDF or image)" htmlFor="file" hint={`Optional, up to ${fmtBytes(MAX_UPLOAD_BYTES)}. Stored encrypted.`} error={tooBig ? 'The file is larger than 5 MB' : undefined}>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-navy-200 p-3 text-sm text-slate-600 hover:border-orange"><Upload className="h-4 w-4" />{file ? `${file.name} · ${fmtBytes(file.size)}` : 'Choose a file'}<input id="file" type="file" accept="application/pdf,image/png,image/jpeg" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        </Field>
        <Field label="Verified by" htmlFor="vby" required hint="Name and qualification of the person verifying, e.g. Dr A. Rao, MD (Pathology)"><Input id="vby" value={verifiedBy} onChange={(e) => setVerifiedBy(e.target.value)} /></Field>
        <Button onClick={() => { setErr(null); setConfirm(true); }} disabled={verifiedBy.trim().length < 3 || tooBig}><CheckCircle2 className="h-4 w-4" /> Review and release</Button>
      </CardBody>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Release this report?" footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Back</Button><Button onClick={() => release.mutate()} disabled={release.isPending}>{release.isPending ? 'Releasing…' : 'Release to member'}</Button></>}>
        <p className="text-sm text-slate-600">The member is notified and the report is saved to their medical records. It can&apos;t be edited after release.</p>
      </Modal>
    </Card>
  );
}

'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, FolderLock, Paperclip } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Modal, Notice, PageHeader } from '@hnw/ui';
import { RECORD_KIND_LABEL, resultFlag, type RecordKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { FlagPill, rangeText } from '@/components/lab-ui';
import type { LabParam } from '@/lib/labs';

interface Share { id: string; patient: string; purpose: string; createdAt: string; expiresAt: string; records: Array<{ id: string; kind: RecordKind; title: string; recordDate: string; provider: string | null; hasFile: boolean }> }
interface Viewed { id: string; title: string; kind: RecordKind; recordDate: string; provider: string | null; notes: string | null; file: { name: string } | null; results: { results: Array<{ testId: string; name: string; values: Record<string, string>; remarks?: string; parameters: LabParam[] }>; impression?: string; verifiedBy: string; labName: string } | null }

export default function SharedRecords() {
  const q = useQuery({ queryKey: ['records', 'shared-with-me'], queryFn: () => api<Share[]>('/records/shared-with-me') });
  const [open, setOpen] = useState<{ share: string; record: string } | null>(null);
  return (
    <div>
      <PageHeader eyebrow="Doctor" title="Records shared with you" description="Patients choose which records to share and for how long. Every view is shown to the patient in their access history." />
      <Notice tone="info" title="Use for the patient's care only" className="mb-5">Access ends automatically when the share expires or the patient revokes it.</Notice>
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<FolderLock className="h-8 w-8" />} title="No records shared with you" description="When a patient shares records, they appear here." /> : (
        <div className="space-y-4">
          {q.data!.map((s) => (
            <Card key={s.id}>
              <CardHeader title={s.patient} description={`${s.purpose} · shared ${fmtDate(s.createdAt)} · until ${fmtDate(s.expiresAt)}`} />
              <CardBody className="space-y-2">
                {s.records.map((r) => (
                  <button key={r.id} onClick={() => setOpen({ share: s.id, record: r.id })} className="flex w-full items-center gap-3 rounded-xl border border-navy-100 p-3 text-left text-sm transition hover:border-orange">
                    <FileText className="h-5 w-5 text-orange" />
                    <span className="flex-1"><span className="block font-medium text-navy">{r.title}</span><span className="text-slate-500">{RECORD_KIND_LABEL[r.kind]} · {fmtDate(r.recordDate)}{r.provider ? ` · ${r.provider}` : ''}</span></span>
                    {r.hasFile && <Paperclip className="h-4 w-4 text-slate-400" aria-label="Has a file" />}
                  </button>
                ))}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      {open && <RecordModal share={open.share} record={open.record} onClose={() => setOpen(null)} />}
    </div>
  );
}

function RecordModal({ share, record, onClose }: { share: string; record: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['records', 'shared', share, record], queryFn: () => api<Viewed>(`/records/shared/${share}/${record}`) });
  const r = q.data;
  return (
    <Modal open onClose={onClose} title={r?.title ?? 'Record'}>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : r && (
        <div className="max-h-[65vh] space-y-3 overflow-y-auto text-sm">
          <p className="text-slate-600"><Badge tone="neutral">{RECORD_KIND_LABEL[r.kind]}</Badge> {fmtDate(r.recordDate)}{r.provider ? ` · ${r.provider}` : ''}</p>
          {r.notes && <p className="whitespace-pre-line">{r.notes}</p>}
          {r.results && (
            <div className="space-y-3">
              {r.results.results.map((t) => (
                <div key={t.testId}>
                  <p className="font-semibold text-navy">{t.name}</p>
                  <table className="mt-1 w-full text-xs"><tbody>
                    {t.parameters.filter((p) => t.values[p.key] !== undefined).map((p) => <tr key={p.key} className="border-b border-navy-50"><td className="py-1">{p.name}</td><td className="font-semibold">{t.values[p.key]} {p.unit}</td><td className="text-slate-500">{rangeText(p.low, p.high)}</td><td><FlagPill flag={resultFlag(p, t.values[p.key])} /></td></tr>)}
                  </tbody></table>
                  {t.remarks && <p className="mt-1 text-slate-600">{t.remarks}</p>}
                </div>
              ))}
              {r.results.impression && <p><b>Impression:</b> {r.results.impression}</p>}
              <p className="text-xs text-slate-500">{r.results.labName} · verified by {r.results.verifiedBy}</p>
            </div>
          )}
          {r.file && <a href={`/api/records/shared/${share}/${record}/file`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-orange-600 underline"><Paperclip className="h-4 w-4" /> Open {r.file.name}</a>}
        </div>
      )}
    </Modal>
  );
}

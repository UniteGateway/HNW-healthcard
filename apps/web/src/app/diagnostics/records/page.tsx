'use client';
import Link from 'next/link';
import { useState } from 'react';
import { FileText, FlaskConical, FolderLock, Paperclip, Share2, Upload, Users } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock, PageHeader, Tabs, buttonClass } from '@hnw/ui';
import { RECORD_KIND_LABEL, type RecordKind } from '@hnw/validation';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { useVault } from '@/lib/labs';

const SOURCE_LABEL = { UPLOAD: 'Uploaded by you', HNW_LAB: 'HNW lab report', HNW_TELE: 'HNW consultation', HNW_HOSPITAL: 'HNW hospital stay' } as const;

function Inner() {
  const q = useVault();
  const [kind, setKind] = useState<'ALL' | RecordKind>('ALL');
  const all = q.data ?? [];
  const kinds = [...new Set(all.map((r) => r.kind))];
  const rows = all.filter((r) => kind === 'ALL' || r.kind === kind);
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Medical records" title="My medical vault" description="Your records are encrypted and private. Only doctors you choose can see them, for as long as you allow." actions={<div className="flex flex-wrap gap-2"><Link href="/diagnostics/records/share" className={buttonClass({ variant: 'secondary' })}><Share2 className="h-4 w-4" /> Share</Link><Link href="/diagnostics/records/upload" className={buttonClass({ variant: 'accent' })}><Upload className="h-4 w-4" /> Upload</Link></div>} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={kind} onChange={setKind} items={[{ value: 'ALL', label: 'All', count: all.length }, ...kinds.map((k) => ({ value: k, label: RECORD_KIND_LABEL[k], count: all.filter((r) => r.kind === k).length }))]} />
        <Link href="/diagnostics/records/consent-history" className="flex items-center gap-1 text-sm font-medium text-orange-600 hover:underline"><Users className="h-4 w-4" /> Who has access</Link>
      </div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : rows.length === 0 ? (
        <EmptyState icon={<FolderLock className="h-8 w-8" />} title="Your vault is empty" description="Lab reports from HNW labs appear here automatically. Upload prescriptions, discharge summaries and older reports too." action={<Link href="/diagnostics/records/upload" className={buttonClass({ variant: 'accent' })}>Upload a record</Link>} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/diagnostics/records/${r.id}`} className="flex h-full gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:shadow-lift">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600">{r.source === 'HNW_LAB' ? <FlaskConical className="h-5 w-5" /> : <FileText className="h-5 w-5" />}</span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-navy">{r.title}</span>
                  <span className="block text-xs text-slate-500">{RECORD_KIND_LABEL[r.kind]} · {fmtDate(r.recordDate)}{r.provider && ` · ${r.provider}`}</span>
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    <Badge tone={r.source === 'HNW_LAB' ? 'info' : 'neutral'}>{SOURCE_LABEL[r.source]}</Badge>
                    {r.file && <Badge tone="neutral"><Paperclip className="mr-0.5 inline h-3 w-3" />File</Badge>}
                    {(r.activeShares ?? 0) > 0 && <Badge tone="warning">Shared with {r.activeShares} doctor{r.activeShares! > 1 ? 's' : ''}</Badge>}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
export default function Vault() {
  return <RequireAuth>{() => <Inner />}</RequireAuth>;
}

'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Select } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { AiNote, AiShell, HealthConsentGate, ProviderBadge } from '@/components/ai-ui';

interface ReportRow { id: string; code: string; reportAt: string | null; lab: string; tests: string[] }
interface Explained {
  code: string; lab: { displayName: string }; releasedAt: string; impression: string | null; outsideCount: number; questions: string[]; disclaimer: string; note: string;
  tests: Array<{ name: string; rows: Array<{ name: string; value: string | null; unit: string | null; flag: string; meaning: string | null; position: string }> }>;
}
const TONE: Record<string, 'success' | 'warning' | 'neutral'> = { NORMAL: 'success', HIGH: 'warning', LOW: 'warning', NA: 'neutral' };
const FLAG: Record<string, string> = { NORMAL: 'In range', HIGH: 'Above range', LOW: 'Below range', NA: 'No range' };

function Explain({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['ai', 'explain', id], queryFn: () => api<Explained>(`/ai/reports/${id}/explain`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const r = q.data!;
  return (
    <div className="space-y-4">
      <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600"><ProviderBadge provider="rules" /> {r.code} · {r.lab.displayName} · released {fmtDate(r.releasedAt)} · {r.outsideCount ? `${r.outsideCount} value${r.outsideCount === 1 ? '' : 's'} outside the lab’s range` : 'all values within the lab’s ranges'}</p>
      {r.impression && <Card><CardBody className="text-sm"><span className="font-semibold text-navy">Lab’s note:</span> {r.impression}</CardBody></Card>}
      {r.tests.map((t) => (
        <Card key={t.name}><CardHeader title={t.name} /><CardBody>
          <ul className="divide-y divide-navy-50">{t.rows.map((p) => (
            <li key={p.name} className="py-3 text-sm">
              <p className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-navy">{p.name}</span><span className="flex items-center gap-2">{p.value ?? '—'} {p.unit}<Badge tone={TONE[p.flag] ?? 'neutral'}>{FLAG[p.flag] ?? p.flag}</Badge></span></p>
              {p.meaning && <p className="mt-1 text-slate-700">{p.meaning}</p>}
              <p className="mt-0.5 text-xs text-slate-500">{p.position}</p>
            </li>))}</ul>
        </CardBody></Card>
      ))}
      <Card><CardHeader title="Questions you could ask your doctor" /><CardBody><ul className="list-disc space-y-1 pl-5 text-sm">{r.questions.map((x) => <li key={x}>{x}</li>)}</ul>
        <Link href="/telemedicine/available-doctors" className="mt-3 inline-block text-sm font-medium text-orange-700 underline">Talk to a doctor online</Link></CardBody></Card>
      <p className="text-xs text-slate-500">{r.note}</p>
      <AiNote>{r.disclaimer}</AiNote>
    </div>
  );
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const id = sp.get('report') ?? '';
  const list = useQuery({ queryKey: ['ai', 'reports'], queryFn: () => api<ReportRow[]>('/ai/reports') });
  if (list.isLoading) return <LoadingBlock rows={3} />;
  if (list.error) return <ErrorState error={list.error} />;
  if (!list.data?.length) return <EmptyState icon={<FileText />} title="No lab reports yet" description="When a lab releases your report, you can see it explained here." action={<Link href="/diagnostics" className="font-medium text-orange-700 underline">Book a test</Link>} />;
  const current = id || list.data[0].id;
  return (
    <div className="space-y-4">
      <label className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium text-navy">Report</span>
        <Select aria-label="Choose a report" value={current} onChange={(e) => router.replace(`/ai/medical-report-explanation?report=${e.target.value}`)} className="max-w-md">
          {list.data.map((r) => <option key={r.id} value={r.id}>{r.code} · {r.lab} · {r.reportAt ? fmtDate(r.reportAt) : ''} · {r.tests.join(', ')}</option>)}
        </Select>
      </label>
      <Explain id={current} />
    </div>
  );
}

export default function ReportExplanationPage() {
  return <AiShell title="Report explainer" description="Plain words for each value in your lab report, and where it sits against the lab’s reference range."><HealthConsentGate><Suspense fallback={<LoadingBlock rows={4} />}><Inner /></Suspense></HealthConsentGate></AiShell>;
}

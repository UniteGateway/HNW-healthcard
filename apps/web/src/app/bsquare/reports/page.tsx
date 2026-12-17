'use client';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, LoadingBlock, Table, Td } from '@hnw/ui';
import { AGE_BAND_LABEL, GROWTH_SOURCE_LABEL, SCREENING_KIND_LABEL, ageLabel, type AgeBand } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import type { ChildView, Followups, Growth, Screening } from '@/lib/bsquare';
import { BsqPage, OutcomeBadge } from '@/components/bsquare-ui';

interface Report { child: ChildView; generatedAt: string; growth: Growth[]; screenings: Screening[]; schools: Array<{ school: string; classSection: string }>; checklists: Array<Followups & { completedAt: string; band: AgeBand }>; disclaimer: string }

async function download(child: ChildView) {
  const data = await api<unknown>(`/bsq/children/${child.id}/export`);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `bsquare-${child.firstName.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json` });
  a.click(); URL.revokeObjectURL(url);
}

function ReportView({ child }: { child: ChildView }) {
  const q = useQuery({ queryKey: ['bsq', 'report', child.id], queryFn: () => api<Report>(`/bsq/children/${child.id}/report`) });
  if (q.isLoading || !q.data) return <LoadingBlock rows={6} />;
  const r = q.data;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print or save as PDF</Button>
        <Button variant="ghost" onClick={() => download(child)}><Download className="h-4 w-4" /> Download data (JSON)</Button>
      </div>
      <Card>
        <CardBody className="grid gap-3 sm:grid-cols-4">
          <div><p className="text-xs text-slate-500">Child</p><p className="font-semibold text-navy">{r.child.name}</p></div>
          <div><p className="text-xs text-slate-500">Date of birth · age</p><p className="font-semibold text-navy">{fmtDate(r.child.dateOfBirth)} · {ageLabel(r.child.ageMonths)}</p></div>
          <div><p className="text-xs text-slate-500">BSquare card</p><p className="font-mono font-semibold text-navy">{r.child.cardNumber}</p></div>
          <div><p className="text-xs text-slate-500">Generated</p><p className="font-semibold text-navy">{fmtDateTime(r.generatedAt)}</p></div>
          {r.schools.length > 0 && <p className="text-sm text-slate-600 sm:col-span-4">School: {r.schools.map((s) => `${s.school} (class ${s.classSection})`).join('; ')}</p>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Screening results" />
        {r.screenings.length ? <Table head={['Date', 'Check', 'Outcome', 'Observations and advice', 'By']}>{r.screenings.map((s) => <tr key={s.id}><Td>{fmtDate(s.releasedAt)}</Td><Td>{SCREENING_KIND_LABEL[s.kind]}</Td><Td><OutcomeBadge outcome={s.outcome} /></Td><Td className="max-w-md whitespace-normal">{s.observations}{s.advice && <span className="block text-slate-500">{s.advice}</span>}</Td><Td>{s.professionalName ?? s.provider}</Td></tr>)}</Table> : <CardBody><p className="text-sm text-slate-500">None released.</p></CardBody>}
      </Card>
      <Card>
        <CardHeader title="Growth" />
        {r.growth.length ? <Table head={['Date', 'Age', 'Height', 'Weight', 'BMI', 'Percentiles (by a professional)', 'Source']}>{r.growth.map((g) => <tr key={g.id}><Td>{fmtDate(g.measuredOn)}</Td><Td>{ageLabel(g.ageMonths)}</Td><Td>{g.heightCm ?? '—'}</Td><Td>{g.weightKg ?? '—'}</Td><Td>{g.bmi ?? '—'}</Td><Td>{[g.heightPercentile != null && `H ${g.heightPercentile}`, g.weightPercentile != null && `W ${g.weightPercentile}`, g.bmiPercentile != null && `BMI ${g.bmiPercentile}`].filter(Boolean).join(' · ') || '—'}</Td><Td><Badge tone="neutral">{GROWTH_SOURCE_LABEL[g.source]}</Badge></Td></tr>)}</Table> : <CardBody><p className="text-sm text-slate-500">No entries.</p></CardBody>}
      </Card>
      <Card>
        <CardHeader title="Milestone checklists" />
        <CardBody>{r.checklists.length ? <ul className="space-y-2 text-sm">{r.checklists.map((c) => <li key={c.completedAt}><span className="font-medium text-navy">{fmtDate(c.completedAt)} ({AGE_BAND_LABEL[c.band]}):</span> {c.discuss.length ? `to discuss — ${c.discuss.map((d) => d.text).join('; ')}` : 'nothing flagged to discuss'}</li>)}</ul> : <p className="text-sm text-slate-500">None completed.</p>}</CardBody>
      </Card>
      <p className="rounded-2xl bg-soft p-3 text-sm text-slate-600">{r.disclaimer}</p>
    </div>
  );
}

export default function ReportsPage() {
  return <BsqPage title="Child health report" description="Everything recorded for your child in one place, to print or take to the doctor.">{(c) => c && <ReportView child={c} />}</BsqPage>;
}

'use client';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { AiNote, AiShell, HealthConsentGate, ProviderBadge } from '@/components/ai-ui';

interface Summary { generatedAt: string; sections: Array<{ title: string; items: string[] }>; talkPoints: string[]; dataUsed: string[]; disclaimer: string; note: string }

function Inner() {
  const q = useQuery({ queryKey: ['ai', 'summary'], queryFn: () => api<Summary>('/ai/health-summary') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const s = q.data!;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <p className="flex items-center gap-2"><ProviderBadge provider="rules" /> Prepared {fmtDateTime(s.generatedAt)}</p>
        <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print for my doctor</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {s.sections.map((sec) => (
          <Card key={sec.title}><CardHeader title={sec.title} /><CardBody><ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{sec.items.map((i) => <li key={i}>{i}</li>)}</ul></CardBody></Card>
        ))}
      </div>
      <Card><CardHeader title="To talk about with your doctor" /><CardBody><ul className="list-disc space-y-1 pl-5 text-sm">{s.talkPoints.map((t) => <li key={t}>{t}</li>)}</ul></CardBody></Card>
      <p className="text-xs text-slate-500">{s.note} Data used: {s.dataUsed.join(', ')}.</p>
      <AiNote>{s.disclaimer}</AiNote>
    </div>
  );
}

export default function HealthSummaryPage() {
  return <AiShell title="Health summary" description="Your HNW records in one page: lab results, device readings, appointments. Facts only, to bring to your doctor."><HealthConsentGate><Inner /></HealthConsentGate></AiShell>;
}

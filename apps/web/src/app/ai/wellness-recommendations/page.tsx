'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Card, CardBody, EmptyState, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { AiNote, AiShell, HealthConsentGate, ProviderBadge } from '@/components/ai-ui';

interface Ideas { ideas: Array<{ title: string; why: string; link: string }>; dataUsed: string[]; disclaimer: string }

function Inner() {
  const q = useQuery({ queryKey: ['ai', 'wellness'], queryFn: () => api<Ideas>('/ai/wellness') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2 text-sm text-slate-600"><ProviderBadge provider="rules" /> Based on: {d.dataUsed.join(', ')}</p>
      {!d.ideas.length ? <EmptyState icon={<Sparkles />} title="You’re on track" description="Nothing to suggest right now. Keep logging and check back next week." /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {d.ideas.map((i) => (
            <Link key={i.title} href={i.link} className="group"><Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-lift"><CardBody className="space-y-1">
              <p className="flex items-center justify-between gap-2 font-semibold text-navy">{i.title}<ArrowRight className="h-4 w-4 text-orange-600" aria-hidden /></p>
              <p className="text-sm text-slate-600">{i.why}</p>
            </CardBody></Card></Link>
          ))}
        </div>
      )}
      <AiNote>{d.disclaimer}</AiNote>
    </div>
  );
}

export default function WellnessIdeasPage() {
  return <AiShell title="Wellness ideas" description="Small, practical next steps from your own activity, sleep and fitness logs."><HealthConsentGate><Inner /></HealthConsentGate></AiShell>;
}

'use client';
import Link from 'next/link';
import { Activity, Bell, FileText, HeartPulse, Search, Stethoscope, Watch } from 'lucide-react';
import { Card, CardBody } from '@hnw/ui';
import { AiChat } from '@/components/ai-chat';
import { AiNote, AiShell } from '@/components/ai-ui';

const TOOLS = [
  { href: '/ai/symptom-guidance', icon: Stethoscope, title: 'Symptom guidance', text: 'Where to get care, and how soon.' },
  { href: '/ai/doctor-matching', icon: Search, title: 'Find the right doctor', text: 'Describe your concern; we suggest a specialty.' },
  { href: '/ai/medical-report-explanation', icon: FileText, title: 'Explain my report', text: 'Plain words for your lab results.' },
  { href: '/ai/health-summary', icon: HeartPulse, title: 'Health summary', text: 'Your records in one page for your doctor.' },
  { href: '/ai/wearable-manager', icon: Watch, title: 'Connect a device', text: 'BP monitor, oximeter, glucometer and more.' },
  { href: '/ai/health-alert-review', icon: Bell, title: 'Device alerts', text: 'Readings that need a look.' },
];

export default function AiAssistantPage() {
  return (
    <AiShell title="AI assistant" description="Help finding HNW services and general health and money information. It supports you and your doctor; it never diagnoses.">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <AiChat mode="GENERAL" placeholder="Ask about HNW services, booking, wellness…" suggestions={['How do I book a free OPD visit?', 'How do home sample collections work?', 'Tips to sleep better', 'How do I order medicines?']} />
          <AiNote>The assistant gives general information and can be wrong. It does not diagnose, prescribe or give personal financial advice. If something feels urgent, call for help first.</AiNote>
        </div>
        <div className="grid content-start gap-3">
          {TOOLS.map((t) => (
            <Link key={t.href} href={t.href} className="group"><Card className="transition group-hover:shadow-lift"><CardBody className="flex gap-3 py-3">
              <t.icon className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden />
              <div><p className="font-semibold text-navy">{t.title}</p><p className="text-sm text-slate-600">{t.text}</p></div>
            </CardBody></Card></Link>
          ))}
          <Link href="/ai/ai-transparency" className="flex items-center gap-2 text-sm font-medium text-navy underline"><Activity className="h-4 w-4" /> What AI uses and how to control it</Link>
        </div>
      </div>
    </AiShell>
  );
}

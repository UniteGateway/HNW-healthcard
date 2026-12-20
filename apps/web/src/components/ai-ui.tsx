'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info, ShieldCheck } from 'lucide-react';
import { Badge, Notice, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { IMG, PageHero } from '@/components/visuals';

const NAV = [
  { href: '/ai', label: 'Assistant', exact: true },
  { href: '/ai/health-summary', label: 'Health summary' },
  { href: '/ai/wellness-recommendations', label: 'Wellness ideas' },
  { href: '/ai/symptom-guidance', label: 'Symptom guidance' },
  { href: '/ai/medical-report-explanation', label: 'Report explainer' },
  { href: '/ai/financial-education-assistant', label: 'Money basics' },
  { href: '/ai/product-discovery', label: 'Find products' },
  { href: '/ai/doctor-matching', label: 'Find a doctor' },
  { href: '/ai/wearable-manager', label: 'My devices' },
  { href: '/ai/device-readings', label: 'Readings' },
  { href: '/ai/health-alert-review', label: 'Alerts' },
  { href: '/ai/ai-transparency', label: 'Privacy & transparency' },
];

export interface AiSettings { useHealthData: boolean; useFinanceProfile: boolean; keepHistory: boolean; updatedAt: string | null; provider: string }
export const useAiSettings = () => useQuery({ queryKey: ['ai', 'settings'], queryFn: () => api<AiSettings>('/ai/settings') });

export function AiShell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const path = usePathname();
  return (
    <div>
      <PageHero image={IMG.smartwatch} eyebrow="HNW AI & devices" title={title} description={description} size="sm" />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <nav aria-label="AI and devices" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
          {NAV.map((n) => {
            const active = n.exact ? path === n.href : path.startsWith(n.href);
            return <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-sm transition', active ? 'bg-navy text-white' : 'bg-white text-slate-700 ring-1 ring-navy-100 hover:bg-navy-50')}>{n.label}</Link>;
          })}
        </nav>
        <RequireAuth>{() => <>{children}</>}</RequireAuth>
      </div>
    </div>
  );
}

export function AiNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <aside className={cn('flex gap-3 rounded-2xl bg-sky-50 p-4 text-sm text-sky-950 ring-1 ring-sky-100', className)}>
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" aria-hidden />
      <div>{children} Emergency: <a href="tel:112" className="font-semibold underline">112</a> · Ambulance <a href="tel:108" className="font-semibold underline">108</a>.</div>
    </aside>
  );
}

export function ProviderBadge({ provider }: { provider: string }) {
  return provider === 'claude' ? <Badge tone="info">Live AI model</Badge> : provider === 'sandbox' ? <Badge tone="warning">Test mode</Badge> : provider === 'rules' ? <Badge tone="neutral">Fixed rules</Badge> : provider === 'safety-check' ? <Badge tone="danger">Safety check</Badge> : <Badge tone="neutral">{provider}</Badge>;
}

/** Shown in place of a feature that needs the health-records consent. */
export function HealthConsentGate({ children }: { children: ReactNode }) {
  const s = useAiSettings();
  if (s.isLoading) return null;
  if (!s.data?.useHealthData) return (
    <Notice tone="info" title="This feature reads your health records">
      <p>It uses your lab results, device readings and wellness logs. Nothing is shared with partners or advertisers. <Link href="/ai/ai-transparency" className="font-semibold underline"><ShieldCheck className="inline h-4 w-4" /> Turn on “Use my health records”</Link> to continue; you can turn it off at any time.</p>
    </Notice>
  );
  return <>{children}</>;
}

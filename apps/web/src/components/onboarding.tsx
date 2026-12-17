'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { PageHeader, buttonClass, cn } from '@hnw/ui';
import { RequireAuth, type Me } from '@/lib/session';

const STEPS = [
  { href: '/auth/profile-details', label: 'Your details' },
  { href: '/auth/address-and-location', label: 'Address' },
  { href: '/auth/family-setup', label: 'Family' },
  { href: '/auth/notification-preferences', label: 'Notifications' },
];

/** Shell for the account set-up steps: progress, title and a "next step" link. Each step can also be opened on its own from Settings. */
export function OnboardingPage({ step, title, description, children, next }: { step: number; title: string; description: string; children: (me: Me) => ReactNode; next?: { href: string; label: string } }) {
  const nxt = next ?? (STEPS[step + 1] ? { href: STEPS[step + 1].href, label: `Next: ${STEPS[step + 1].label}` } : { href: '/member', label: 'Finish' });
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <ol className="mb-6 flex flex-wrap items-center gap-2 text-xs font-semibold" aria-label="Set-up progress">
        {STEPS.map((s, i) => (
          <li key={s.href} className="flex items-center gap-2" aria-current={i === step ? 'step' : undefined}>
            <Link href={s.href} className="flex items-center gap-2">
              <span className={cn('grid h-6 w-6 place-items-center rounded-full', i < step ? 'bg-emerald-500 text-white' : i === step ? 'bg-orange text-white' : 'bg-navy-50 text-slate-500')}>{i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
              <span className={i === step ? 'text-navy' : 'text-slate-500'}>{s.label}</span>
            </Link>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-6 bg-navy-100" aria-hidden />}
          </li>
        ))}
      </ol>
      <PageHeader eyebrow="Set up your account" title={title} description={description} />
      <RequireAuth>{(me) => <>
        {children(me)}
        <div className="mt-8 flex justify-end"><Link href={nxt.href} className={buttonClass({ variant: 'secondary' })}>{nxt.label} <ArrowRight className="h-4 w-4" /></Link></div>
      </>}</RequireAuth>
    </div>
  );
}

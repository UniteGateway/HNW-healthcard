import Image from 'next/image';
import type { ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Logo } from './brand';
import { MembershipCard } from './membership-card';
import { IMG } from './visuals';

const POINTS = ['One sign-in for members, providers and HNW staff', 'Consent-controlled access to your health information', 'Verified providers with current licences'];

/** Split-screen layout for sign-in and registration: brand photography on the left, form on the right. */
export function AuthShell({ title, subtitle, children, image = IMG.familyHome }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode; image?: string }) {
  return (
    <div className="grid min-h-[calc(100vh-4.5rem)] lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative isolate hidden overflow-hidden bg-navy-900 text-white lg:block">
        <Image src={image} alt="" fill priority sizes="50vw" className="-z-20 object-cover" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-navy-900 via-navy-900/70 to-navy-900/30" />
        <div aria-hidden className="absolute -bottom-20 -right-20 -z-10 h-80 w-80 rounded-full bg-orange/30 blur-3xl" />
        <div className="flex h-full flex-col justify-between p-10 xl:p-14">
          <Logo tone="light" className="h-12 w-auto" />
          <div>
            <div className="mb-8 w-72 -rotate-3 drop-shadow-2xl"><MembershipCard tier="PLATINUM" /></div>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-orange-300">One card for</p>
            <p className="mt-1 text-4xl font-bold leading-tight">Health &amp; Wealth Solutions</p>
            <ul className="mt-6 space-y-2.5 text-sm text-white/85">
              {POINTS.map((p) => <li key={p} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-orange" aria-hidden /> {p}</li>)}
            </ul>
          </div>
        </div>
      </aside>
      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md animate-fade-up">
          <h1 className="text-3xl font-bold tracking-tight text-navy">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </div>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Logo } from '@/components/brand';
import { MembershipCard } from '@/components/membership-card';
import { useMe } from '@/lib/session';
import { LANG_KEY, getLang, t } from '@/lib/member';

/** Splash: signed-in members go to their home; first-time visitors choose a language, then see the walkthrough. */
export default function Splash() {
  const router = useRouter();
  const me = useMe();
  const [lang, setLang] = useState('en');
  useEffect(() => setLang(getLang()), []);
  useEffect(() => {
    if (me.isLoading) return;
    const timer = setTimeout(() => {
      if (me.data) router.replace('/member');
      else if (!window.localStorage.getItem(LANG_KEY)) router.replace('/auth/language-selection');
      else if (!window.localStorage.getItem('hnw-walkthrough')) router.replace('/auth/welcome-walkthrough');
    }, 1600);
    return () => clearTimeout(timer);
  }, [me.isLoading, me.data, router]);
  const tx = t(lang);
  return (
    <div className="relative isolate grid min-h-[calc(100vh-4.5rem)] place-items-center overflow-hidden bg-navy-900 px-6 text-white">
      <div aria-hidden className="absolute -left-24 -top-24 -z-10 h-96 w-96 rounded-full bg-orange/25 blur-3xl" />
      <div aria-hidden className="absolute -bottom-32 -right-16 -z-10 h-[28rem] w-[28rem] rounded-full bg-gold/20 blur-3xl" />
      <div className="flex flex-col items-center text-center">
        <Logo tone="light" className="h-16 w-auto animate-fade-up" />
        <div className="mt-10 w-72 -rotate-6 drop-shadow-2xl motion-safe:animate-fade-up"><MembershipCard tier="PLATINUM" /></div>
        <p className="mt-10 text-xs font-semibold uppercase tracking-[0.3em] text-orange-300">HNW — Health &amp; Wealth</p>
        <p className="mt-2 text-2xl font-bold sm:text-3xl">{tx.tagline}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3" aria-live="polite">
          {me.data ? <span className="text-sm text-white/70">Opening your HNW…</span> : <>
            <Link href="/auth/welcome-walkthrough" className="inline-flex h-11 items-center rounded-full bg-orange px-6 font-semibold text-white hover:bg-orange-600">{tx.getStarted}</Link>
            <Link href="/login" className="inline-flex h-11 items-center rounded-full bg-white/10 px-6 font-semibold ring-1 ring-white/30 hover:bg-white/20">{tx.signIn}</Link>
          </>}
        </div>
      </div>
    </div>
  );
}

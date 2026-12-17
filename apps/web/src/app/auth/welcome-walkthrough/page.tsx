'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CreditCard, FolderLock, Siren, Stethoscope } from 'lucide-react';
import { cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { IMG } from '@/components/visuals';
import { getLang, t } from '@/lib/member';

const ICONS = [CreditCard, Stethoscope, FolderLock, Siren];
const PICS = [IMG.familyHome, IMG.telemedicine, IMG.labs, IMG.hospital];

export default function Walkthrough() {
  const router = useRouter();
  const me = useMe();
  const [lang, setLang] = useState('en');
  const [i, setI] = useState(0);
  useEffect(() => setLang(getLang()), []);
  const tx = t(lang);
  const slides = tx.slides;
  const last = i === slides.length - 1;
  async function finish() {
    window.localStorage.setItem('hnw-walkthrough', '1');
    if (me.data) { await api('/me/walkthrough-done', { method: 'POST' }).catch(() => undefined); router.push('/member'); }
    else router.push('/register');
  }
  const Icon = ICONS[i];
  return (
    <div className="mx-auto grid min-h-[calc(100vh-4.5rem)] max-w-6xl items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-2" lang={lang}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl shadow-lift lg:aspect-[4/5]">
        {PICS.map((p, k) => <Image key={p} src={p} alt="" fill sizes="(min-width:1024px) 50vw, 100vw" className={cn('object-cover transition-opacity duration-500', k === i ? 'opacity-100' : 'opacity-0')} priority={k === 0} />)}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy-900/70 to-transparent" />
        <span className={cn('absolute bottom-5 left-5 grid h-14 w-14 place-items-center rounded-2xl text-white shadow-lg', i === 3 ? 'bg-red-600' : 'bg-orange')}><Icon className="h-7 w-7" /></span>
      </div>
      <div>
        <p className="text-sm font-semibold text-orange-600">{i + 1} / {slides.length}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl" aria-live="polite">{slides[i].title}</h1>
        <p className="mt-4 text-lg text-slate-600">{slides[i].body}</p>
        {i === 3 && <div className="mt-4 flex gap-2"><a href="tel:112" className="rounded-full bg-red-600 px-4 py-2 font-semibold text-white">112</a><a href="tel:108" className="rounded-full bg-red-600 px-4 py-2 font-semibold text-white">108</a></div>}
        <div className="mt-8 flex gap-2" role="tablist" aria-label="Slides">
          {slides.map((s, k) => <button key={k} role="tab" aria-selected={k === i} aria-label={`${k + 1}: ${s.title}`} onClick={() => setI(k)} className={cn('h-2 rounded-full transition-all', k === i ? 'w-8 bg-orange' : 'w-2 bg-navy-100')} />)}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {i > 0 && <button type="button" onClick={() => setI(i - 1)} className="inline-flex h-11 items-center gap-1 rounded-full px-4 font-medium text-navy ring-1 ring-navy-100"><ArrowLeft className="h-4 w-4" /></button>}
          <button type="button" onClick={() => (last ? finish() : setI(i + 1))} className="inline-flex h-11 items-center gap-2 rounded-full bg-orange px-6 font-semibold text-white hover:bg-orange-600">{last ? (me.data ? tx.continue : tx.createAccount) : tx.next} <ArrowRight className="h-4 w-4" /></button>
          {!last && <button type="button" onClick={finish} className="text-sm font-medium text-slate-500 underline">{tx.skip}</button>}
          {!me.data && <Link href="/login" className="ml-auto text-sm font-semibold text-navy underline">{tx.signIn}</Link>}
        </div>
      </div>
    </div>
  );
}

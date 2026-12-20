'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { Button, Notice, cn } from '@hnw/ui';
import { LANGUAGES } from '@hnw/validation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { AuthShell } from '@/components/auth-shell';
import { useLang } from '@/lib/i18n';
import { LANG_KEY, getLang, t } from '@/lib/member';

export default function LanguageSelection() {
  const router = useRouter();
  const me = useMe();
  const ctx = useLang();
  const [lang, setLang] = useState('en');
  useEffect(() => setLang(getLang()), []);
  const save = useMutation({
    mutationFn: async () => {
      window.localStorage.setItem(LANG_KEY, lang);
      ctx.setLang(lang as Parameters<typeof ctx.setLang>[0]);
      if (me.data) await api('/me/details', { method: 'PATCH', body: { language: lang } });
    },
    onSuccess: () => router.push(me.data ? '/member/settings' : '/auth/welcome-walkthrough'),
  });
  const tx = t(lang);
  const chosen = LANGUAGES.find((l) => l.code === lang);
  return (
    <AuthShell title={tx.chooseLanguage} subtitle={tx.languageHint}>
      <div role="radiogroup" aria-label="Language" className="grid grid-cols-2 gap-2">
        {LANGUAGES.map((l) => (
          <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} onClick={() => setLang(l.code)} lang={l.code}
            className={cn('relative rounded-2xl p-4 text-left ring-1 transition', lang === l.code ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-navy-100 hover:ring-orange')}>
            <span className="block text-lg font-semibold">{l.native}</span>
            <span className={cn('text-xs', lang === l.code ? 'text-white/70' : 'text-slate-500')}>{l.name}{!l.translated && ' · coming soon'}</span>
            {lang === l.code && <Check className="absolute right-3 top-3 h-4 w-4 text-orange-300" />}
          </button>
        ))}
      </div>
      {chosen && !chosen.translated && <Notice tone="info" className="mt-4">{chosen.name} is not translated yet. We will remember your choice and switch when it is ready.</Notice>}
      {chosen?.translated && lang !== 'en' && <p className="mt-4 text-xs text-slate-500" lang={lang}>{tx.partial}</p>}
      {save.error && <Notice tone="danger" className="mt-4">{(save.error as Error).message}</Notice>}
      <Button variant="accent" className="mt-6 w-full" loading={save.isPending} onClick={() => save.mutate()}><span lang={lang}>{tx.continue}</span></Button>
    </AuthShell>
  );
}

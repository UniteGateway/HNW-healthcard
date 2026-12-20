'use client';
import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Bot, Send, User } from 'lucide-react';
import { Button, Card, CardBody, Notice, Textarea, cn } from '@hnw/ui';
import type { AiMode } from '@hnw/validation';
import { api } from '@/lib/api';
import { ProviderBadge } from '@/components/ai-ui';

interface Reply { text: string; emergency: boolean; crisis: boolean; blocked: boolean; provider: string; model: string | null; disclaimer: string; dataUsed: string[]; removed: string[] }
interface Turn { role: 'user' | 'assistant'; content: string; meta?: Reply }

export function AiChat({ mode, suggestions, placeholder }: { mode: AiMode; suggestions: string[]; placeholder: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const m = useMutation({
    mutationFn: (message: string) => api<Reply>('/ai/ask', { method: 'POST', body: { mode, message, history: turns.slice(-10).map(({ role, content }) => ({ role, content })) } }),
    onSuccess: (r) => { setTurns((t) => [...t, { role: 'assistant', content: r.text, meta: r }]); setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 50); },
  });
  const send = (msg: string) => {
    const q = msg.trim();
    if (q.length < 2 || m.isPending) return;
    setTurns((t) => [...t, { role: 'user', content: q }]);
    setText('');
    m.mutate(q);
  };
  return (
    <Card>
      <CardBody className="space-y-4">
        <div role="log" aria-live="polite" aria-label="Conversation" className="max-h-[480px] min-h-[200px] space-y-3 overflow-y-auto">
          {!turns.length && (
            <div className="space-y-3 py-4 text-center">
              <Bot className="mx-auto h-10 w-10 text-navy-300" aria-hidden />
              <p className="text-sm text-slate-600">Ask a question, or start with one of these:</p>
              <div className="flex flex-wrap justify-center gap-2">{suggestions.map((s) => <button key={s} type="button" onClick={() => send(s)} className="rounded-full bg-navy-50 px-3 py-1.5 text-sm text-navy hover:bg-navy-100">{s}</button>)}</div>
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={cn('flex gap-2', t.role === 'user' ? 'justify-end' : 'justify-start')}>
              {t.role === 'assistant' && <Bot className="mt-1 h-5 w-5 shrink-0 text-navy-400" aria-hidden />}
              <div className={cn('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm', t.role === 'user' ? 'bg-navy text-white' : t.meta?.blocked ? 'bg-red-50 text-red-900 ring-1 ring-red-200' : 'bg-slate-50 text-slate-800 ring-1 ring-slate-100')}>
                <p className="whitespace-pre-line">{t.content}</p>
                {t.meta && (
                  <div className="mt-2 space-y-1 border-t border-black/5 pt-2 text-xs text-slate-500">
                    <p className="flex flex-wrap items-center gap-2"><ProviderBadge provider={t.meta.provider} />{t.meta.dataUsed.length ? `Used: ${t.meta.dataUsed.join(', ')}` : 'No personal records used'}</p>
                    {t.meta.removed.length > 0 && <p>Part of this answer was removed by our safety check.</p>}
                    {(t.meta.emergency || t.meta.crisis) && <p className="flex gap-3 font-semibold"><a className="underline" href="tel:112">Call 112</a><a className="underline" href="tel:108">Call 108</a>{t.meta.crisis && <a className="underline" href="tel:14416">Tele-MANAS 14416</a>}</p>}
                    <p>{t.meta.disclaimer}</p>
                  </div>
                )}
              </div>
              {t.role === 'user' && <User className="mt-1 h-5 w-5 shrink-0 text-slate-400" aria-hidden />}
            </div>
          ))}
          {m.isPending && <p className="text-sm text-slate-500">Thinking…</p>}
          <div ref={end} />
        </div>
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <Textarea aria-label="Your question" rows={2} maxLength={1500} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }} className="flex-1" />
          <Button type="submit" variant="accent" loading={m.isPending} disabled={text.trim().length < 2}><Send className="h-4 w-4" /> Send</Button>
        </form>
        <p className="text-xs text-slate-500">Don’t share full Aadhaar, card numbers, passwords or OTPs. Conversations are kept in your private log unless you turn history off.</p>
      </CardBody>
    </Card>
  );
}

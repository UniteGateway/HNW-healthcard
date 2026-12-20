'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Clock3, Languages, MessageSquare, Mic, MicOff, Phone, PhoneOff, Send, ShieldAlert, Star, Video, VideoOff } from 'lucide-react';
import { Badge, Button, Card, Input, cn } from '@hnw/ui';
import { RX_LIST_LABEL, TELE_STATUS_LABEL, type TeleStatus } from '@hnw/validation';
import { useWebRtcCall, type CallState } from '@/lib/webrtc';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtTime, formatINR } from '@/lib/format';
import { CONSULT_LABEL, CONSULT_TONE, MODE_LABEL, SEX_LABEL, type ChatMessage, type ConsultMode, type ConsultStatus, type RxBody, type TeleDoctor } from '@/lib/tele';

const DOT: Record<TeleStatus, string> = { ONLINE: 'bg-emerald-500', BUSY: 'bg-amber-500', SCHEDULED: 'bg-sky-500', OFFLINE: 'bg-slate-400' };
const PILL: Record<TeleStatus, string> = { ONLINE: 'bg-emerald-50 text-emerald-700 ring-emerald-200', BUSY: 'bg-amber-50 text-amber-800 ring-amber-200', SCHEDULED: 'bg-sky-50 text-sky-800 ring-sky-200', OFFLINE: 'bg-slate-100 text-slate-600 ring-slate-200' };

export function StatusPill({ status, next, className }: { status: TeleStatus; next?: string | null; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1', PILL[status], className)}>
      <span className={cn('h-2 w-2 rounded-full', DOT[status], status === 'ONLINE' && 'animate-pulse')} aria-hidden />
      {TELE_STATUS_LABEL[status]}
      {status === 'SCHEDULED' && next && <span className="font-normal">· {fmtDateTime(next)}</span>}
    </span>
  );
}

export function ConsultBadge({ status }: { status: ConsultStatus }) {
  return <Badge tone={CONSULT_TONE[status]}>{CONSULT_LABEL[status]}</Badge>;
}

export const initials = (n: string) => n.replace(/\(.*?\)/g, '').replace(/^Dr\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function Avatar({ name, status, size = 'md' }: { name: string; status?: TeleStatus; size?: 'sm' | 'md' | 'lg' }) {
  const s = size === 'lg' ? 'h-20 w-20 text-2xl' : size === 'sm' ? 'h-9 w-9 text-xs' : 'h-14 w-14 text-base';
  return (
    <span className={cn('relative grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-navy to-navy-600 font-bold text-white shadow', s)}>
      {initials(name)}
      {status && <span className={cn('absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full ring-2 ring-white', DOT[status])} aria-label={TELE_STATUS_LABEL[status]} />}
    </span>
  );
}

export const ModeIcon = ({ mode, className }: { mode: ConsultMode; className?: string }) => {
  const I = mode === 'VIDEO' ? Video : mode === 'AUDIO' ? Phone : MessageSquare;
  return <I className={className} aria-hidden />;
};

export function DoctorCard({ d, covered }: { d: TeleDoctor; covered?: boolean }) {
  const canNow = d.status === 'ONLINE' || d.status === 'BUSY';
  return (
    <Card className="group flex flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
      <div className="flex items-start gap-4">
        <Avatar name={d.name} status={d.status} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/telemedicine/doctors/${d.id}`} className="font-semibold text-navy hover:underline">{d.name}</Link>
            <BadgeCheck className="h-4 w-4 text-emerald-600" aria-label="Registration verified by HNW" />
          </div>
          <p className="text-sm text-slate-600">{d.specialtyLabel}{d.qualifications ? ` · ${d.qualifications}` : ''}</p>
          <p className="truncate text-xs text-slate-500">{d.yearsExperience} yrs · {d.org.displayName}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <StatusPill status={d.status} next={d.nextOnlineAt} />
        {canNow && d.waitMinutes !== null && <span className="inline-flex items-center gap-1 text-slate-600"><Clock3 className="h-3.5 w-3.5" aria-hidden />{d.waitMinutes === 0 ? 'No wait' : `~${d.waitMinutes} min wait`}</span>}
        {d.ratingCount > 0 && <span className="inline-flex items-center gap-1 text-slate-600"><Star className="h-3.5 w-3.5 fill-gold text-gold" aria-hidden />{d.ratingAvg.toFixed(1)} ({d.ratingCount})</span>}
        {d.languages.length > 0 && <span className="inline-flex items-center gap-1 text-slate-500"><Languages className="h-3.5 w-3.5" aria-hidden />{d.languages.slice(0, 3).join(', ')}</span>}
      </div>
      <div className="mt-4 flex items-end justify-between gap-3 border-t border-navy-50 pt-4">
        <div>
          <div className="flex gap-1.5 text-slate-500">{d.modes.map((m) => <span key={m} title={MODE_LABEL[m]} className="grid h-7 w-7 place-items-center rounded-lg bg-navy-50"><ModeIcon mode={m} className="h-3.5 w-3.5" /></span>)}</div>
          <p className="mt-1.5 text-sm font-semibold text-navy">{covered ? <><s className="mr-1 font-normal text-slate-400">{formatINR(d.feePaise)}</s><span className="text-emerald-700">Covered by membership</span></> : formatINR(d.feePaise)}</p>
        </div>
        <Link href={`/telemedicine/doctors/${d.id}`} className={cn('rounded-full px-4 py-2 text-sm font-semibold transition', canNow ? 'bg-orange text-white hover:bg-orange-600' : 'bg-navy-50 text-navy hover:bg-navy-100')}>
          {canNow ? 'Consult now' : 'Book a time'}
        </Link>
      </div>
      {d.isDemo && <p className="mt-3 text-[11px] text-slate-400">Fictional sample doctor</p>}
    </Card>
  );
}

/** Teleconsultation is never for emergencies. Shown on every telemedicine surface. */
export function TeleUrgentNotice({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn('flex items-start gap-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-red-100', className)}>
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p>
        <span className="font-semibold">Not for emergencies.</span> For chest pain, breathing difficulty, stroke signs, seizures, severe bleeding or thoughts of self-harm, call <a className="font-semibold underline" href="tel:112">112</a> or an ambulance on <a className="font-semibold underline" href="tel:108">108</a>.
        {!compact && <> <Link href="/telemedicine/urgent-care-guidance" className="font-semibold underline">When to seek urgent care</Link></>}
      </p>
    </div>
  );
}

function MediaView({ stream, muted, className, label }: { stream: MediaStream | null; muted?: boolean; className?: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} aria-label={label} className={className} />;
}

const CALL_STATE_LABEL: Record<CallState, string> = {
  idle: 'Starting…', media: 'Asking for microphone and camera…', waiting: 'Waiting for the other person to join…', connecting: 'Connecting…', connected: 'Connected', failed: 'Couldn’t connect', ended: 'Call ended',
};

/**
 * The call stage: a direct browser-to-browser audio or video call (WebRTC). Only the connection set-up passes
 * through HNW, over the signed-in socket; audio and video go between the two browsers, encrypted.
 */
export function CallStage({ consultId, mode, otherName, selfName, startedAt, live, role }: { consultId: string; mode: ConsultMode; otherName: string; selfName: string; startedAt: string | null; live: boolean; role: 'patient' | 'doctor' }) {
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(mode === 'VIDEO');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const tok = useQuery({ queryKey: ['tele', 'call', consultId], enabled: live && mode !== 'CHAT', queryFn: () => api<{ provider: string; live: boolean; token: string | null; peerToPeer?: boolean; iceServers?: RTCIceServer[] }>(`/tele/consults/${consultId}/call`), staleTime: 60 * 60_000 });
  const call = useWebRtcCall({ consultId, role, video: mode === 'VIDEO', enabled: live && mode !== 'CHAT' && !!tok.data?.peerToPeer, iceServers: tok.data?.iceServers });
  const secs = startedAt ? Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000)) : 0;
  const clock = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  const showRemoteVideo = mode === 'VIDEO' && call.remote && call.remoteMedia.cam && call.state === 'connected';
  return (
    <div className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 text-white shadow-card" data-call-state={call.state}>
      <div aria-hidden className="absolute -right-16 -top-16 -z-10 h-64 w-64 rounded-full bg-orange/20 blur-3xl" />
      <div className="relative z-10 flex items-center justify-between px-5 pt-4 text-xs text-white/70">
        <span className="inline-flex items-center gap-1.5"><span className={cn('h-2 w-2 rounded-full', live ? 'animate-pulse bg-red-500' : 'bg-white/40')} aria-hidden />{live ? `${MODE_LABEL[mode]} call · ${clock}` : 'Call ended'}</span>
        <span role="status">{CALL_STATE_LABEL[call.state]}</span>
      </div>
      <div className="relative grid min-h-[260px] place-items-center px-6 py-8 sm:min-h-[360px]">
        {mode === 'VIDEO' && <MediaView stream={call.remote} label={`${otherName}’s video`} className={cn('absolute inset-0 h-full w-full object-cover', !showRemoteVideo && 'invisible')} />}
        {mode !== 'VIDEO' && call.remote && <MediaView stream={call.remote} label={`${otherName}’s audio`} className="hidden" />}
        {!showRemoteVideo && (
          <div className="text-center">
            <span className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-white/10 text-3xl font-bold ring-4 ring-white/10">{initials(otherName)}</span>
            <p className="mt-3 text-lg font-semibold">{otherName}</p>
            <p className="text-sm text-white/60">{call.state === 'connected' ? (mode === 'VIDEO' ? 'Camera off' : 'Voice call') : CALL_STATE_LABEL[call.state]}{call.state === 'connected' && !call.remoteMedia.mic ? ' · muted' : ''}</p>
          </div>
        )}
      </div>
      {mode === 'VIDEO' && (
        <div className="absolute bottom-20 right-4 z-10 grid h-24 w-32 place-items-center overflow-hidden rounded-2xl bg-navy-600/80 text-sm ring-1 ring-white/20 sm:h-28 sm:w-40">
          {cam && call.local ? <MediaView stream={call.local} muted label="Your camera" className="h-full w-full scale-x-[-1] object-cover" /> : cam ? <span className="font-semibold">{initials(selfName)} · You</span> : <VideoOff className="h-5 w-5 text-white/60" aria-label="Camera off" />}
        </div>
      )}
      <div className="relative z-10 flex items-center justify-center gap-3 pb-5">
        <button type="button" onClick={() => { setMic((v) => { call.setTrack('audio', !v, cam); return !v; }); }} aria-pressed={!mic} aria-label={mic ? 'Mute' : 'Unmute'} className={cn('grid h-12 w-12 place-items-center rounded-full transition', mic ? 'bg-white/15 hover:bg-white/25' : 'bg-white text-navy')}>{mic ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}</button>
        {mode === 'VIDEO' && <button type="button" onClick={() => { setCam((v) => { call.setTrack('video', !v, mic); return !v; }); }} aria-pressed={!cam} aria-label={cam ? 'Turn camera off' : 'Turn camera on'} className={cn('grid h-12 w-12 place-items-center rounded-full transition', cam ? 'bg-white/15 hover:bg-white/25' : 'bg-white text-navy')}>{cam ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}</button>}
        {call.state === 'failed' && <button type="button" onClick={() => call.retry()} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-navy">Try again</button>}
      </div>
      {(call.error || call.state === 'failed') && (
        <p className="relative z-10 border-t border-white/10 bg-black/30 px-5 py-2.5 text-center text-xs text-white/80">{call.error || 'Your networks couldn’t connect directly. Try again, switch to another network, or use the chat.'}</p>
      )}
      {tok.data && !tok.data.peerToPeer && !tok.data.live && (
        <p className="relative z-10 border-t border-white/10 bg-black/20 px-5 py-2.5 text-center text-xs text-white/70">Test mode: no audio or video is transmitted. Use the chat to talk.</p>
      )}
    </div>
  );
}

export function ChatPanel({ consultId, canSend, emptyHint }: { consultId: string; canSend: boolean; emptyHint?: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const q = useQuery({ queryKey: ['tele', 'chat', consultId], queryFn: () => api<{ restricted: boolean; items: ChatMessage[] }>(`/tele/consults/${consultId}/messages`), refetchInterval: canSend ? 3_000 : false });
  const send = useMutation({
    mutationFn: (body: string) => api(`/tele/consults/${consultId}/messages`, { body: { body } }),
    onSuccess: () => {
      setText('');
      qc.invalidateQueries({ queryKey: ['tele', 'chat', consultId] });
    },
  });
  const items = q.data?.items ?? [];
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [items.length]);
  return (
    <div className="flex h-full min-h-[320px] flex-col">
      <div className="flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
        {items.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">{emptyHint ?? 'No messages yet.'}</p> : items.map((m) => (
          <div key={m.id} className={cn('flex', m.mine ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[80%] rounded-2xl px-3.5 py-2 text-sm', m.mine ? 'rounded-br-md bg-navy text-white' : 'rounded-bl-md bg-navy-50 text-navy')}>
              <p className="whitespace-pre-wrap">{m.body}</p>
              <p className={cn('mt-0.5 text-[10px]', m.mine ? 'text-white/60' : 'text-slate-500')}>{m.fromDoctor ? 'Doctor' : 'Patient'} · {fmtTime(m.createdAt)}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {canSend && (
        <form className="flex gap-2 border-t border-navy-50 p-3" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate(text.trim()); }}>
          <Input aria-label="Message" placeholder="Type a message" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
          <Button type="submit" variant="accent" loading={send.isPending} aria-label="Send"><Send className="h-4 w-4" /></Button>
        </form>
      )}
      {send.error && <p className="px-3 pb-3 text-xs text-red-700">{(send.error as Error).message}</p>}
    </div>
  );
}

export function PrescriptionView({ rx, className }: { rx: RxBody; className?: string }) {
  return (
    <article className={cn('rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/60 print:shadow-none print:ring-0', className)}>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-navy-100 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-600">e-Prescription</p>
          <h2 className="mt-1 text-xl font-bold text-navy">{rx.doctor.name}</h2>
          <p className="text-sm text-slate-600">{rx.doctor.qualifications}</p>
          <p className="text-xs text-slate-500">Reg. no. {rx.doctor.registration ?? '—'}{rx.doctor.council ? ` · ${rx.doctor.council}` : ''}</p>
          <p className="text-xs text-slate-500">{rx.doctor.org}{rx.doctor.address ? `, ${rx.doctor.address}` : ''}{rx.doctor.phone ? ` · ${rx.doctor.phone}` : ''}</p>
        </div>
        <div className="text-right text-sm">
          <p className="font-mono font-semibold text-navy">{rx.code}</p>
          <p className="text-slate-500">Issued {fmtDateTime(rx.issuedAt)}</p>
          <p className="text-slate-500">Valid until {fmtDate(rx.validUntil)}</p>
          <p className="text-xs text-slate-400">{MODE_LABEL[rx.mode as ConsultMode] ?? rx.mode} teleconsultation · {rx.consultCode}</p>
        </div>
      </header>
      <div className="grid gap-2 border-b border-navy-100 py-4 text-sm sm:grid-cols-3">
        <p><span className="text-slate-500">Patient</span><br /><span className="font-medium text-navy">{rx.patient.name}</span></p>
        <p><span className="text-slate-500">Age / sex</span><br /><span className="font-medium text-navy">{rx.patient.age} yrs · {SEX_LABEL[rx.patient.sex] ?? rx.patient.sex}</span></p>
        <p><span className="text-slate-500">Diagnosis</span><br /><span className="font-medium text-navy">{rx.diagnosis}</span></p>
        {rx.patient.guardian && <p className="sm:col-span-3"><span className="text-slate-500">Guardian present:</span> {rx.patient.guardian}</p>}
      </div>
      <p className="mt-4 text-3xl font-serif font-bold text-navy" aria-hidden>℞</p>
      <ol className="mt-2 space-y-3">
        {rx.items.map((it, i) => (
          <li key={i} className="rounded-2xl bg-soft p-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold text-navy">{i + 1}. {it.name}{it.strength ? ` ${it.strength}` : ''}</p>
              <span className="text-[11px] text-slate-500" title={RX_LIST_LABEL[it.list]}>List {it.list}</span>
            </div>
            <p className="text-slate-700">{it.dose} · {it.frequency} · {it.durationDays} day{it.durationDays === 1 ? '' : 's'}</p>
            {it.instructions && <p className="text-xs text-slate-500">{it.instructions}</p>}
          </li>
        ))}
      </ol>
      {rx.advice && <p className="mt-4 text-sm"><span className="font-semibold text-navy">Advice:</span> {rx.advice}</p>}
      <footer className="mt-6 flex flex-wrap items-end justify-between gap-3 border-t border-navy-100 pt-4 text-xs text-slate-500">
        <p className="max-w-md">Issued after a teleconsultation under India’s Telemedicine Practice Guidelines. Controlled substances (Schedule X / NDPS) cannot be prescribed this way. Dispense only from a licensed pharmacy.</p>
        <p className="text-right"><span className="block font-serif text-base italic text-navy">{rx.doctor.name}</span>Digitally issued · {fmtDateTime(rx.issuedAt)}</p>
      </footer>
    </article>
  );
}

export function Stars({ value, onChange, size = 'md' }: { value: number; onChange?: (n: number) => void; size?: 'sm' | 'md' }) {
  const s = size === 'sm' ? 'h-4 w-4' : 'h-7 w-7';
  return (
    <div className="flex gap-1" role={onChange ? 'radiogroup' : undefined} aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => onChange(n)}>
            <Star className={cn(s, n <= value ? 'fill-gold text-gold' : 'text-slate-300')} />
          </button>
        ) : (
          <Star key={n} className={cn(s, n <= value ? 'fill-gold text-gold' : 'text-slate-300')} aria-hidden />
        ),
      )}
    </div>
  );
}

export const patientLine = (p: { name?: string; patientName?: string; age?: number; patientAge?: number; sex?: string; patientSex?: string }) =>
  `${p.name ?? p.patientName} · ${p.age ?? p.patientAge} yrs · ${SEX_LABEL[(p.sex ?? p.patientSex) as string] ?? p.sex ?? p.patientSex}`;

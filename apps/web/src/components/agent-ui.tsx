'use client';
import { useEffect, useState } from 'react';
import { CheckCircle2, Tag, XCircle } from 'lucide-react';
import { Badge, Field, Input } from '@hnw/ui';
import { COMMISSION_STATUS_LABELS, normaliseAgentCode, isAgentCode, AGENT_STATUS_LABELS } from '@hnw/validation';
import { api } from '@/lib/api';

const KEY = 'hnw.agentCode';

export interface AgentProgram {
  plans: Array<{ tier: string; name: string; pricePaise: number; rateBps: number; commissionPaise: number }>;
  holdDays: number; tdsBps: number; minPayoutPaise: number; attributionDays: number;
  codeOfConduct: string[];
}
export interface AgentView {
  id: string; code: string; kind: string; displayName: string; businessName: string | null; gstin: string | null; pan: string;
  city: string; channel: string | null; status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED'; commissionBps: number | null;
  payoutHint: string | null; reviewNote: string | null; reviewedAt: string | null; createdAt: string;
}
export interface Commission {
  id: string; orderCode: string; orderKind: string; tier: string; buyerInitials: string; basePaise: number; rateBps: number;
  amountPaise: number; status: 'HELD' | 'APPROVED' | 'PAID' | 'REVERSED'; releaseAt: string; reversedReason: string | null; createdAt: string;
}
export type Totals = Partial<Record<Commission['status'], { amountPaise: number; count: number }>>;

/** Remembers a partner code from a shared link (?agent=CODE) for the attribution window. */
export function captureAgentCode(days = 30) {
  if (typeof window === 'undefined') return;
  const c = new URLSearchParams(window.location.search).get('agent');
  if (c && isAgentCode(normaliseAgentCode(c))) localStorage.setItem(KEY, JSON.stringify({ code: normaliseAgentCode(c), until: Date.now() + days * 86_400_000 }));
}
export function storedAgentCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { code: string; until: number } | null;
    if (v && v.until > Date.now()) return v.code;
    localStorage.removeItem(KEY);
  } catch { /* ignore */ }
  return '';
}
export function clearAgentCode() { if (typeof window !== 'undefined') localStorage.removeItem(KEY); }

/** Invisible: drop it on any page so shared links are remembered. */
export function AgentCapture() {
  useEffect(() => { captureAgentCode(); }, []);
  return null;
}

/**
 * Optional partner code at checkout. Returns the validated code (or '' when blank). Invalid codes block nothing on
 * the client; the server refuses them with a clear message.
 */
export function AgentCodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [state, setState] = useState<{ valid: boolean; name?: string } | null>(null);
  useEffect(() => { captureAgentCode(); if (!value) { const s = storedAgentCode(); if (s) onChange(s); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const c = normaliseAgentCode(value);
    if (!c) { setState(null); return; }
    if (!isAgentCode(c)) { setState({ valid: false }); return; }
    let live = true;
    api<{ valid: boolean; name?: string }>(`/agents/validate/${encodeURIComponent(c)}`).then((r) => live && setState(r)).catch(() => live && setState(null));
    return () => { live = false; };
  }, [value]);
  return (
    <Field label="Sales partner code (optional)" htmlFor="agent-code" hint="If an HNW sales partner helped you choose, enter their code. It doesn't change your price.">
      <div className="relative">
        <Tag className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <Input id="agent-code" className="pl-10 uppercase" placeholder="HNWA-XXXXXX" value={value} maxLength={11} autoComplete="off" onChange={(e) => onChange(e.target.value.toUpperCase())} />
      </div>
      {state?.valid && <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700" role="status"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />Partner: {state.name}</p>}
      {state && !state.valid && <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-700" role="status"><XCircle className="h-3.5 w-3.5" aria-hidden />This code isn&apos;t active. Clear it to continue without a partner.</p>}
    </Field>
  );
}

export const commissionTone = (s: Commission['status']) => (s === 'PAID' ? 'success' : s === 'APPROVED' ? 'info' : s === 'REVERSED' ? 'danger' : 'warning') as 'success' | 'info' | 'danger' | 'warning';
export function CommissionBadge({ status }: { status: Commission['status'] }) {
  return <Badge tone={commissionTone(status)}>{COMMISSION_STATUS_LABELS[status] ?? status}</Badge>;
}
export function AgentStatusBadge({ status }: { status: AgentView['status'] }) {
  const tone = status === 'ACTIVE' ? 'success' : status === 'PENDING' ? 'warning' : 'danger';
  return <Badge tone={tone}>{AGENT_STATUS_LABELS[status] ?? status}</Badge>;
}
export const pct = (bps: number) => `${(bps / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;

'use client';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, Field, Input, Modal, Select } from '@hnw/ui';
import { api } from '@/lib/api';

export interface CouponRow { id: string; code: string; title: string; kind: 'PERCENT' | 'FLAT'; value: number; minOrderPaise: number; maxDiscountPaise: number | null; startsAt: string | null; endsAt: string | null; usageLimit: number | null; perUserLimit: number; usedCount: number; active: boolean; orgId: string | null; isDemo: boolean }

const day = (d: string | null) => (d ? d.slice(0, 10) : '');

/** Create or edit a coupon. `path` is the collection endpoint (seller or HNW). */
export function CouponModal({ coupon, path, onClose, onSaved, funder = 'you' }: { coupon?: CouponRow; path: string; onClose: () => void; onSaved: () => void; funder?: string }) {
  const [f, setF] = useState({
    code: coupon?.code ?? '', title: coupon?.title ?? '', kind: coupon?.kind ?? 'PERCENT', value: coupon ? String(coupon.kind === 'PERCENT' ? coupon.value / 100 : coupon.value / 100) : '',
    min: coupon ? String(coupon.minOrderPaise / 100) : '0', max: coupon?.maxDiscountPaise ? String(coupon.maxDiscountPaise / 100) : '', startsAt: day(coupon?.startsAt ?? null), endsAt: day(coupon?.endsAt ?? null),
    usageLimit: coupon?.usageLimit ? String(coupon.usageLimit) : '', perUserLimit: String(coupon?.perUserLimit ?? 1), active: coupon?.active ?? true,
  });
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  const m = useMutation({
    mutationFn: () => {
      const body = { code: f.code, title: f.title, kind: f.kind, value: Math.round(Number(f.value) * 100), minOrderPaise: Math.round(Number(f.min || 0) * 100), maxDiscountPaise: f.max ? Math.round(Number(f.max) * 100) : null, startsAt: f.startsAt || null, endsAt: f.endsAt || null, usageLimit: f.usageLimit ? Number(f.usageLimit) : null, perUserLimit: Number(f.perUserLimit), active: f.active };
      return coupon ? api(`${path}/${coupon.id}`, { method: 'PUT', body }) : api(path, { body });
    },
    onSuccess: () => { onSaved(); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title={coupon ? `Edit ${coupon.code}` : 'New coupon'} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" disabled={m.isPending || !f.code || f.title.trim().length < 3 || !Number(f.value)} onClick={() => m.mutate()}>Save coupon</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Code" htmlFor="cc" required hint="4–16 letters or digits"><Input id="cc" value={f.code} onChange={(e) => set('code', e.target.value.toUpperCase())} maxLength={16} disabled={!!coupon} /></Field>
        <Field label="Title shown to members" htmlFor="ct" required><Input id="ct" value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={80} /></Field>
        <Field label="Type" htmlFor="ck"><Select id="ck" value={f.kind} onChange={(e) => set('kind', e.target.value)}><option value="PERCENT">Percent off</option><option value="FLAT">Rupees off</option></Select></Field>
        <Field label={f.kind === 'PERCENT' ? 'Percent (max 50)' : 'Rupees off'} htmlFor="cv" required><Input id="cv" type="number" min={1} max={f.kind === 'PERCENT' ? 50 : undefined} value={f.value} onChange={(e) => set('value', e.target.value)} /></Field>
        <Field label="Minimum order (₹)" htmlFor="cm"><Input id="cm" type="number" min={0} value={f.min} onChange={(e) => set('min', e.target.value)} /></Field>
        {f.kind === 'PERCENT' && <Field label="Maximum discount (₹)" htmlFor="cx"><Input id="cx" type="number" min={0} value={f.max} onChange={(e) => set('max', e.target.value)} /></Field>}
        <Field label="Starts" htmlFor="cs"><Input id="cs" type="date" value={f.startsAt} onChange={(e) => set('startsAt', e.target.value)} /></Field>
        <Field label="Ends" htmlFor="ce"><Input id="ce" type="date" value={f.endsAt} onChange={(e) => set('endsAt', e.target.value)} /></Field>
        <Field label="Total uses (budget)" htmlFor="cu" hint="Blank for no limit"><Input id="cu" type="number" min={1} value={f.usageLimit} onChange={(e) => set('usageLimit', e.target.value)} /></Field>
        <Field label="Uses per member" htmlFor="cp"><Input id="cp" type="number" min={1} max={10} value={f.perUserLimit} onChange={(e) => set('perUserLimit', e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> Active</label>
      </div>
      <p className="mt-3 text-xs text-slate-500">The discount is funded by {funder}. Members see the minimum order, end date and who funds it.</p>
      {m.error && <p role="alert" className="mt-2 text-sm text-rose-700">{(m.error as Error).message}</p>}
    </Modal>
  );
}

'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PhoneCall } from 'lucide-react';
import { Button, Field, Input, Modal, Notice, Select, Textarea } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { LinkButton } from './link-button';
import type { Product } from './wealth-ui';

/** Ask a partner to call you back. Contact details go to that partner only, with your consent, for 30 days. */
export function CallbackButton({ product, label = 'Ask them to call me', variant = 'accent' }: { product: Product; label?: ReactNode; variant?: 'accent' | 'secondary' }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ preferredTime: 'MORNING', message: '', consent: false });
  const m = useMutation({
    mutationFn: () => api<{ code: string }>('/wealth/leads', { method: 'POST', body: { productId: product.id, ...f } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }),
  });
  return (
    <>
      <Button variant={variant} size="sm" onClick={() => { m.reset(); setOpen(true); }}><PhoneCall className="h-4 w-4" /> {label}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Callback from ${product.partner.name}`}
        footer={m.isSuccess ? <Button onClick={() => setOpen(false)}>Done</Button> : <Button variant="accent" loading={m.isPending} disabled={!f.consent} onClick={() => m.mutate()}>Send request</Button>}>
        {m.isSuccess ? (
          <Notice tone="success" title={`Request ${m.data.code} sent`}>{product.partner.name} can see your name and phone number for 30 days. You can withdraw the request any time from <Link href="/wealth/transactions" className="underline">Transactions</Link>.</Notice>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">About <span className="font-medium text-navy">{product.name}</span>. They’ll explain the product; nothing is bought until you sign with them.</p>
            <Field label="Best time to call" htmlFor="pt"><Select id="pt" value={f.preferredTime} onChange={(e) => setF({ ...f, preferredTime: e.target.value })}><option value="MORNING">Morning (9–12)</option><option value="AFTERNOON">Afternoon (12–4)</option><option value="EVENING">Evening (4–7)</option></Select></Field>
            <Field label="Anything they should know? (optional)" htmlFor="msg"><Textarea id="msg" rows={3} maxLength={300} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
            <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /> I agree to share my name, phone and email with {product.partner.name} so they can contact me about this product.</label>
            {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
          </div>
        )}
      </Modal>
    </>
  );
}

export function ConsentBox({ partner, checked, onChange, extra }: { partner: string; checked: boolean; onChange: (v: boolean) => void; extra?: ReactNode }) {
  return (
    <label className="flex items-start gap-2 rounded-2xl bg-gold-50 p-3 text-sm text-slate-700 ring-1 ring-gold-100">
      <input type="checkbox" className="mt-1 h-4 w-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>I agree to share these details and my financial profile with <span className="font-semibold">{partner}</span> to assess this application. {extra} I can withdraw before the application is completed. HNW does not share my medical records.</span>
    </label>
  );
}

export function useApplicant(defaultName?: string) {
  return useState({ fullName: defaultName ?? '', pan: '', aadhaarLast4: '', addressLine: '', pincode: '', purpose: '', hospitalName: '', nominee: '' });
}

export function ApplicantFields({ f, setF, medical, nominee }: { f: ReturnType<typeof useApplicant>[0]; setF: (v: ReturnType<typeof useApplicant>[0]) => void; medical?: boolean; nominee?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Full name as on PAN" htmlFor="fn"><Input id="fn" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} required maxLength={80} /></Field>
      <Field label="PAN" htmlFor="pan" hint="10 characters, like ABCDE1234F"><Input id="pan" value={f.pan} onChange={(e) => setF({ ...f, pan: e.target.value.toUpperCase() })} required maxLength={10} autoComplete="off" /></Field>
      <Field label="Aadhaar — last 4 digits only (optional)" htmlFor="ad" hint="Never enter your full Aadhaar number here."><Input id="ad" inputMode="numeric" value={f.aadhaarLast4} onChange={(e) => setF({ ...f, aadhaarLast4: e.target.value.replace(/\D/g, '').slice(0, 4) })} maxLength={4} autoComplete="off" /></Field>
      <Field label="PIN code" htmlFor="pin"><Input id="pin" inputMode="numeric" value={f.pincode} onChange={(e) => setF({ ...f, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })} required /></Field>
      <Field label="Address" htmlFor="addr" className="sm:col-span-2"><Input id="addr" value={f.addressLine} onChange={(e) => setF({ ...f, addressLine: e.target.value })} required maxLength={200} /></Field>
      {medical && <Field label="Hospital name" htmlFor="hosp" hint="Only the hospital and its estimate — no diagnosis needed."><Input id="hosp" value={f.hospitalName} onChange={(e) => setF({ ...f, hospitalName: e.target.value })} required maxLength={120} /></Field>}
      {nominee && <Field label="Nominee (optional)" htmlFor="nom"><Input id="nom" value={f.nominee} onChange={(e) => setF({ ...f, nominee: e.target.value })} maxLength={80} /></Field>}
      <Field label="Purpose (optional)" htmlFor="pur" className={medical || nominee ? '' : 'sm:col-span-2'}><Input id="pur" value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} maxLength={200} /></Field>
    </div>
  );
}

/** The next step for a product, by category. */
export function ProductActions({ p }: { p: Product }) {
  switch (p.category) {
    case 'LOAN': return <><LinkButton href={`/wealth/application?code=${p.code}`} variant="accent">Apply</LinkButton><LinkButton href={`/wealth/eligibility?code=${p.code}`} variant="secondary">Check eligibility</LinkButton></>;
    case 'CARD': return <><LinkButton href={`/wealth/application?code=${p.code}`} variant="accent">Apply for this card</LinkButton><CallbackButton product={p} variant="secondary" /></>;
    case 'INSURANCE': return <><LinkButton href={`/wealth/insurance-application?code=${p.code}`} variant="accent">Get a quote</LinkButton><CallbackButton product={p} variant="secondary" /></>;
    case 'INVESTMENT': return <CallbackButton product={p} />;
    case 'ADVISORY': return <LinkButton href={`/wealth/advisor-booking?code=${p.code}`} variant="accent">Book a session</LinkButton>;
  }
}


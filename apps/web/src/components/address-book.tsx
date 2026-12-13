'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Home, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, LoadingBlock, Modal, Notice, Select, cn } from '@hnw/ui';
import { INDIAN_STATES } from '@hnw/validation';
import { api } from '@/lib/api';
import type { Address } from '@/lib/member';

const EMPTY = { label: 'Home', line1: '', line2: '', landmark: '', city: '', state: 'Maharashtra', pincode: '', isDefault: false };

function AddressForm({ initial, onDone }: { initial?: Address; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState(initial ? { ...EMPTY, ...initial, line2: initial.line2 ?? '', landmark: initial.landmark ?? '' } : EMPTY);
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const m = useMutation({
    mutationFn: () => api<Address[]>(initial ? `/me/addresses/${initial.id}` : '/me/addresses', { method: initial ? 'PATCH' : 'POST', body: { ...f, line2: f.line2 || undefined, landmark: f.landmark || undefined } }),
    onSuccess: (d) => { qc.setQueryData(['addresses'], d); qc.invalidateQueries({ queryKey: ['details'] }); onDone(); },
  });
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Label" htmlFor="a-label"><Select id="a-label" value={f.label} onChange={set('label')}>{['Home', 'Work', 'Parents', 'Other'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
      <Field label="PIN code" htmlFor="a-pin" required><Input id="a-pin" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={f.pincode} onChange={(e) => setF({ ...f, pincode: e.target.value.replace(/\D/g, '') })} /></Field>
      <Field label="House / flat and street" htmlFor="a-l1" required className="sm:col-span-2"><Input id="a-l1" autoComplete="address-line1" value={f.line1} onChange={set('line1')} /></Field>
      <Field label="Area or locality" htmlFor="a-l2" className="sm:col-span-2"><Input id="a-l2" autoComplete="address-line2" value={f.line2} onChange={set('line2')} /></Field>
      <Field label="Landmark" htmlFor="a-lm" hint="Helps home sample collectors and couriers find you."><Input id="a-lm" value={f.landmark} onChange={set('landmark')} /></Field>
      <Field label="City" htmlFor="a-city" required><Input id="a-city" autoComplete="address-level2" value={f.city} onChange={set('city')} /></Field>
      <Field label="State or union territory" htmlFor="a-state" required className="sm:col-span-2"><Select id="a-state" value={f.state} onChange={set('state')}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} className="h-4 w-4 accent-orange" /> Use as my main address (also sets my city for benefits)</label>
      {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as Error).message}</Notice>}
      <div className="sm:col-span-2"><Button type="submit" variant="accent" loading={m.isPending} disabled={f.line1.length < 3 || f.city.length < 2 || f.pincode.length !== 6}>Save address</Button></div>
    </form>
  );
}

/** The member's saved addresses. With `onSelect`, works as a picker (card delivery). */
export function AddressBook({ selected, onSelect }: { selected?: string; onSelect?: (id: string) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/me/addresses') });
  const [edit, setEdit] = useState<Address | 'new' | null>(null);
  const del = useMutation({ mutationFn: (id: string) => api<Address[]>(`/me/addresses/${id}`, { method: 'DELETE' }), onSuccess: (d) => qc.setQueryData(['addresses'], d) });
  if (q.isLoading) return <LoadingBlock rows={2} />;
  const list = q.data ?? [];
  return (
    <div className="space-y-3">
      {list.length === 0 ? <EmptyState icon={<MapPin />} title="No addresses yet" description="Add one for home sample collection and card delivery." /> : (
        <div className="grid gap-3 md:grid-cols-2" role={onSelect ? 'radiogroup' : undefined} aria-label={onSelect ? 'Delivery address' : undefined}>
          {list.map((a) => (
            <Card key={a.id} className={cn('p-4', onSelect && 'cursor-pointer', selected === a.id && 'ring-2 ring-orange')} role={onSelect ? 'radio' : undefined} aria-checked={onSelect ? selected === a.id : undefined} tabIndex={onSelect ? 0 : undefined}
              onClick={() => onSelect?.(a.id)} onKeyDown={(e) => { if (onSelect && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); onSelect(a.id); } }}>
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-navy-50 text-navy"><Home className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold text-navy">{a.label} {a.isDefault && <Badge tone="success">Main</Badge>}</p>
                  <p className="text-slate-600">{a.line1}{a.line2 ? `, ${a.line2}` : ''}</p>
                  <p className="text-slate-600">{a.city}, {a.state} {a.pincode}</p>
                  {a.landmark && <p className="text-xs text-slate-500">Near {a.landmark}</p>}
                </div>
                {!onSelect && <div className="flex gap-1">
                  <Button variant="ghost" size="sm" aria-label={`Edit ${a.label} address`} onClick={() => setEdit(a)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label={`Delete ${a.label} address`} onClick={() => del.mutate(a.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>}
              </div>
            </Card>
          ))}
        </div>
      )}
      <Button variant="secondary" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> Add an address</Button>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Add an address' : 'Edit address'}>
        {edit && <AddressForm initial={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />}
      </Modal>
    </div>
  );
}

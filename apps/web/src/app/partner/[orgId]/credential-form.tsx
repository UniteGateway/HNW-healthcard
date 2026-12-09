'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Field, Input, Notice, Select } from '@hnw/ui';
import { CREDENTIAL_LABELS, CredentialType } from '@hnw/validation';
import { api } from '@/lib/api';

/** Adds a licence / registration. Documents are referenced by id; binary upload to object storage is a planned integration. */
export function CredentialForm({ orgId, suggested, professionalId, resourceId, onDone }: { orgId: string; suggested?: string[]; professionalId?: string; resourceId?: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const types = Object.values(CredentialType);
  const [f, setF] = useState({ type: suggested?.[0] ?? types[0], number: '', issuingAuthority: '', issuedAt: '', expiresAt: '', documentRef: '' });
  const m = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/credentials`, {
        method: 'POST',
        body: {
          type: f.type, number: f.number, issuingAuthority: f.issuingAuthority,
          issuedAt: f.issuedAt ? new Date(f.issuedAt).toISOString() : undefined,
          expiresAt: f.expiresAt ? new Date(f.expiresAt).toISOString() : undefined,
          documentRef: f.documentRef || undefined, professionalId, resourceId,
        },
      }),
    onSuccess: () => {
      setF((x) => ({ ...x, number: '', issuingAuthority: '', issuedAt: '', expiresAt: '', documentRef: '' }));
      qc.invalidateQueries();
      onDone?.();
    },
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Document type" htmlFor="ct" required className="sm:col-span-2">
        <Select id="ct" value={f.type} onChange={set('type')}>
          {suggested?.length ? <optgroup label="Required">{suggested.map((t) => <option key={t} value={t}>{CREDENTIAL_LABELS[t as CredentialType]}</option>)}</optgroup> : null}
          <optgroup label="All">{types.map((t) => <option key={t} value={t}>{CREDENTIAL_LABELS[t]}</option>)}</optgroup>
        </Select>
      </Field>
      <Field label="Number" htmlFor="cn" required><Input id="cn" value={f.number} onChange={set('number')} required minLength={3} /></Field>
      <Field label="Issuing authority" htmlFor="ca" required><Input id="ca" value={f.issuingAuthority} onChange={set('issuingAuthority')} required /></Field>
      <Field label="Issued on" htmlFor="ci"><Input id="ci" type="date" value={f.issuedAt} onChange={set('issuedAt')} /></Field>
      <Field label="Valid until" htmlFor="ce"><Input id="ce" type="date" value={f.expiresAt} onChange={set('expiresAt')} /></Field>
      <Field label="Document reference" htmlFor="cd" hint="Storage reference of the scanned copy" className="sm:col-span-2"><Input id="cd" value={f.documentRef} onChange={set('documentRef')} /></Field>
      {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as Error).message}</Notice>}
      <div className="sm:col-span-2"><Button type="submit" loading={m.isPending}>Submit for HNW review</Button></div>
    </form>
  );
}

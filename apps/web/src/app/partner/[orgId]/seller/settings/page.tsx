'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Select, Textarea } from '@hnw/ui';
import { INDIAN_STATES } from '@hnw/validation';
import { api } from '@/lib/api';
import { useOrg } from '../../org-context';
import { SellerTabs, sellerKey } from '../shared';

interface Prof { tagline: string | null; about: string | null; dispatchDays: number; shipsTo: 'ALL_INDIA' | 'LISTED_STATES'; states: string[]; returnAddress: string | null }

export default function StoreSettings() {
  const { org, canAdmin } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: sellerKey(org.id, 'profile'), queryFn: () => api<Prof>(`/orgs/${org.id}/mart/profile`) });
  const [f, setF] = useState<Prof | null>(null);
  useEffect(() => { if (q.data && !f) setF(q.data); }, [q.data, f]);
  const m = useMutation({ mutationFn: () => api(`/orgs/${org.id}/mart/profile`, { method: 'PUT', body: { ...f, tagline: f!.tagline || null, about: f!.about || null, returnAddress: f!.returnAddress || null } }), onSuccess: () => qc.invalidateQueries({ queryKey: sellerKey(org.id) }) });
  if (q.isLoading || !f) return q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <LoadingBlock rows={6} />;
  const toggleState = (s: string) => setF({ ...f, states: f.states.includes(s) ? f.states.filter((x) => x !== s) : [...f.states, s] });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Store settings" description="What members see on your storefront, and where you ship." />
      <SellerTabs orgId={org.id} />
      <form className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <Card><CardHeader title="Storefront" /><CardBody className="space-y-4">
          <Field label="Tagline" htmlFor="tl"><Input id="tl" value={f.tagline ?? ''} onChange={(e) => setF({ ...f, tagline: e.target.value })} maxLength={120} /></Field>
          <Field label="About your store" htmlFor="ab" hint="No health claims."><Textarea id="ab" rows={5} value={f.about ?? ''} onChange={(e) => setF({ ...f, about: e.target.value })} maxLength={1500} /></Field>
        </CardBody></Card>
        <Card><CardHeader title="Shipping & returns" /><CardBody className="space-y-4">
          <Field label="Dispatch within" htmlFor="dd"><Select id="dd" value={f.dispatchDays} onChange={(e) => setF({ ...f, dispatchDays: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{d} day{d === 1 ? '' : 's'}</option>)}</Select></Field>
          <Field label="Ship to" htmlFor="st"><Select id="st" value={f.shipsTo} onChange={(e) => setF({ ...f, shipsTo: e.target.value as Prof['shipsTo'] })}><option value="ALL_INDIA">All of India</option><option value="LISTED_STATES">Only some states</option></Select></Field>
          {f.shipsTo === 'LISTED_STATES' && <fieldset><legend className="mb-2 text-sm font-medium text-navy">States you ship to</legend><div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto text-sm">{INDIAN_STATES.map((s) => <label key={s} className="flex items-center gap-2"><input type="checkbox" checked={f.states.includes(s)} onChange={() => toggleState(s)} /> {s}</label>)}</div></fieldset>}
          <Field label="Return address" htmlFor="ra" hint="Where members send returns. Shown only on approved returns."><Textarea id="ra" rows={3} value={f.returnAddress ?? ''} onChange={(e) => setF({ ...f, returnAddress: e.target.value })} maxLength={300} /></Field>
        </CardBody></Card>
        <div className="lg:col-span-2 space-y-2">
          {m.isSuccess && <Notice tone="success">Saved.</Notice>}
          {m.error && <p role="alert" className="text-sm text-rose-700">{(m.error as Error).message}</p>}
          <Button type="submit" variant="accent" disabled={!canAdmin || m.isPending}>Save settings</Button>
          {!canAdmin && <p className="text-xs text-slate-500">Only store owners and admins can change settings.</p>}
        </div>
      </form>
    </div>
  );
}

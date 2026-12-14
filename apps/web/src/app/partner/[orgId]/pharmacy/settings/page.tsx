'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { pct } from '@/lib/pharmacy';
import { useOrg } from '../../org-context';
import { PharmacyTabs, useOverview } from '../shared';

export default function Settings() {
  const { org, canAdmin } = useOrg();
  const qc = useQueryClient();
  const ov = useOverview(org.id);
  const [f, setF] = useState({ homeDelivery: true, storePickup: true, pins: '', openingHours: '', deliveryEstimate: '' });
  useEffect(() => { const p = ov.data?.profile; if (p) setF({ homeDelivery: p.homeDelivery, storePickup: p.storePickup, pins: p.servicePincodes.join(', '), openingHours: p.openingHours ?? '', deliveryEstimate: p.deliveryEstimate ?? '' }); }, [ov.data]);
  const pins = f.pins.split(/[\s,]+/).filter(Boolean);
  const bad = pins.filter((p) => !/^[1-9]\d{5}$/.test(p));
  const m = useMutation({ mutationFn: () => api(`/orgs/${org.id}/pharmacy/profile`, { method: 'PUT', body: { homeDelivery: f.homeDelivery, storePickup: f.storePickup, servicePincodes: pins, openingHours: f.openingHours, deliveryEstimate: f.deliveryEstimate || undefined } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['pharmacy-ws', org.id] }) });
  if (ov.isLoading) return <LoadingBlock rows={4} />;
  if (ov.error) return <ErrorState error={ov.error} />;
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Pharmacy" title="Delivery settings" description="How members receive orders from you, and where you deliver." />
      <PharmacyTabs orgId={org.id} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px] [&>*]:min-w-0">
        <Card>
          <CardHeader title="Service" />
          <CardBody className="grid gap-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" disabled={!canAdmin} checked={f.homeDelivery} onChange={(e) => setF({ ...f, homeDelivery: e.target.checked })} /> Home delivery by our own delivery staff</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" disabled={!canAdmin} checked={f.storePickup} onChange={(e) => setF({ ...f, storePickup: e.target.checked })} /> Store pickup</label>
            <Field label="PIN codes you deliver to" htmlFor="sp" hint="Separate with commas. Leave empty to accept any PIN code." error={bad.length ? `Not valid: ${bad.join(', ')}` : undefined}><Textarea id="sp" rows={2} disabled={!canAdmin} value={f.pins} onChange={(e) => setF({ ...f, pins: e.target.value })} /></Field>
            <Field label="Opening hours" htmlFor="oh" required><Input id="oh" disabled={!canAdmin} value={f.openingHours} onChange={(e) => setF({ ...f, openingHours: e.target.value })} placeholder="e.g. 8 am – 11 pm, all days" /></Field>
            <Field label="Usual delivery time" htmlFor="de" hint="Shown to members as an estimate, never a promise"><Input id="de" disabled={!canAdmin} value={f.deliveryEstimate} onChange={(e) => setF({ ...f, deliveryEstimate: e.target.value })} placeholder="e.g. 2–4 hours" /></Field>
            {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
            {m.isSuccess && <Notice tone="success">Saved.</Notice>}
            {canAdmin && <Button variant="accent" disabled={!!bad.length || f.openingHours.trim().length < 3 || (!f.homeDelivery && !f.storePickup)} loading={m.isPending} onClick={() => m.mutate()}>Save</Button>}
          </CardBody>
        </Card>
        <div className="space-y-4">
          <Notice tone="info" title="Fees">Delivery is free for members for now, set by HNW. HNW’s commission for your pharmacy is {pct(ov.data!.org.commissionBps)} of the medicines’ value, plus GST on the commission. Changes apply only to new orders.</Notice>
          <Notice tone="warning">Don’t promise fixed delivery times. Medicine delivery is never an emergency service.</Notice>
        </div>
      </div>
    </div>
  );
}

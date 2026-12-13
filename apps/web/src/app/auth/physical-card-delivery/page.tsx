'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Truck } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, LoadingBlock, Notice, PageHeader, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { AddressBook } from '@/components/address-book';
import type { Deliveries } from '@/lib/member';

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['deliveries'], queryFn: () => api<Deliveries>('/me/card-deliveries') });
  const [addressId, setAddressId] = useState<string>();
  const m = useMutation({ mutationFn: () => api('/me/card-deliveries', { method: 'POST', body: { addressId } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  const d = q.data!;
  if (!d.membership) return <EmptyState icon={<CreditCard />} title="No active membership" description="Choose a plan first; your printed card follows." action={<Link href="/auth/membership-selection" className={buttonClass({ variant: 'accent' })}>Choose a plan</Link>} />;
  if (!d.canRequestFirst) return (
    <Notice tone="success">Your printed card has already been requested. <Link href="/membership/physical-card-tracking" className="font-semibold underline">Track it</Link>.</Notice>
  );
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Where should we send it?" />
        <CardBody className="space-y-4">
          <p className="text-sm text-slate-600">Card ending <strong>{d.membership.cardLast4}</strong> for {d.membership.holderName}. The first printed card is free. Your digital card works straight away.</p>
          <AddressBook selected={addressId} onSelect={setAddressId} />
          <Notice tone="warning">Test mode: no courier is connected yet. Requests are tracked, and an HNW administrator moves them through printing and dispatch.</Notice>
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
          {m.isSuccess ? <Notice tone="success">Requested. <Link href="/membership/physical-card-tracking" className="font-semibold underline">Track your card</Link>.</Notice> :
            <Button variant="accent" disabled={!addressId} loading={m.isPending} onClick={() => m.mutate()}><Truck className="h-4 w-4" /> Request my printed card</Button>}
        </CardBody>
      </Card>
    </div>
  );
}

export default function PhysicalCardDeliveryPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Membership" title="Printed card delivery" description="Get a printed HNW card to carry. Delivery usually takes 7–10 days once couriers are live." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}

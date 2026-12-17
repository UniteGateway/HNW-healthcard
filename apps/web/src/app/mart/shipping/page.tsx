'use client';
import { useQuery } from '@tanstack/react-query';
import { Clock, MapPin, PackageCheck, Truck } from 'lucide-react';
import { Card, CardBody, CardHeader, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { AddressBook } from '@/components/address-book';
import { MartShell } from '@/components/mart-ui';

export default function Shipping() {
  const s = useQuery({ queryKey: ['mart', 'settings'], queryFn: () => api<{ shippingFeePaise: number; freeShippingAbovePaise: number; salesEnabled: boolean }>('/mart/settings') });
  const fee = s.data ? (s.data.shippingFeePaise === 0 ? 'Free delivery on every order right now.' : `${formatINR(s.data.shippingFeePaise)} per seller parcel${s.data.freeShippingAbovePaise ? `, free above ${formatINR(s.data.freeShippingAbovePaise)} from one seller` : ''}.`) : '';
  const facts = [
    { icon: Truck, title: 'Delivery charges', body: s.isLoading ? 'Loading…' : fee },
    { icon: PackageCheck, title: 'One parcel per seller', body: 'Each seller packs and ships their own items, so a multi-seller order arrives in several parcels with separate tracking.' },
    { icon: Clock, title: 'Dispatch time', body: 'Each seller shows how many days they take to dispatch. Delivery usually takes 2–6 days after dispatch, depending on your PIN code.' },
    { icon: MapPin, title: 'Where we deliver', body: 'Most sellers ship across India. A few ship only to some states; the product page tells you before you add it to your cart.' },
  ];
  return (
    <MartShell title="Shipping & delivery" description="What to expect after you order.">
      <div className="grid gap-4 sm:grid-cols-2">{facts.map((f) => <Card key={f.title}><CardBody className="flex gap-3"><f.icon className="h-6 w-6 shrink-0 text-orange-600" aria-hidden /><div><p className="font-medium text-navy">{f.title}</p><p className="text-sm text-slate-600">{f.body}</p></div></CardBody></Card>)}</div>
      <Card><CardHeader title="Your delivery addresses" description="Addresses are encrypted. A seller sees an address only for orders they need to ship." /><CardBody><RequireAuth>{() => <AddressBook />}</RequireAuth></CardBody></Card>
      {s.isLoading && <LoadingBlock rows={1} />}
    </MartShell>
  );
}

'use client';
import Link from 'next/link';
import { Notice, buttonClass } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { AddressBook } from '@/components/address-book';
import { PharmacyShell } from '@/components/pharmacy-ui';

export default function PharmacyAddress() {
  return (
    <PharmacyShell title="Delivery addresses" description="Saved addresses are encrypted. A pharmacy sees the address only for an order you place with it." actions={<Link href="/pharmacy/nearby-pharmacies" className={buttonClass({ variant: 'secondary' })}>Who delivers to me?</Link>}>
      <RequireAuth>{() => <AddressBook />}</RequireAuth>
      <Notice tone="info">Each pharmacy delivers only to the PIN codes it serves. If yours isn’t covered, choose store pickup or another pharmacy.</Notice>
    </PharmacyShell>
  );
}

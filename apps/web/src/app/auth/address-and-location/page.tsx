'use client';
import { Notice } from '@hnw/ui';
import { OnboardingPage } from '@/components/onboarding';
import { AddressBook } from '@/components/address-book';

export default function AddressPage() {
  return (
    <OnboardingPage step={1} title="Address and location" description="Used for home sample collection and delivering your printed card. Addresses are encrypted.">
      {() => <div className="space-y-4">
        <Notice tone="info">We don&apos;t track your location. Your main address only sets your city, which decides the partners and benefits you see.</Notice>
        <AddressBook />
      </div>}
    </OnboardingPage>
  );
}

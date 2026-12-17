'use client';
import Link from 'next/link';
import { Notice } from '@hnw/ui';
import { OnboardingPage } from '@/components/onboarding';
import { FamilyEditor } from '@/components/family-editor';

export default function FamilySetupPage() {
  return (
    <OnboardingPage step={2} title="Add your family" description="Book care for family members from one account. Gold and Platinum include family cards.">
      {() => <div className="space-y-4">
        <Notice tone="info">Adults must agree to be added. Children&apos;s details are only used for their own bookings. You can issue family cards later from <Link href="/membership/family-card-management" className="font-semibold underline">Family card management</Link>.</Notice>
        <FamilyEditor />
      </div>}
    </OnboardingPage>
  );
}

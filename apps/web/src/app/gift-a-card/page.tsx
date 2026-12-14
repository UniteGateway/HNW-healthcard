import type { Metadata } from 'next';
import { CalendarHeart, Gift, Mail, ShieldCheck } from 'lucide-react';
import { Notice } from '@hnw/ui';
import { MembershipCard } from '@/components/membership-card';
import { IMG, PageHero } from '@/components/visuals';
import { EnquiryForm } from '@/components/site-ui';
import { FeatureGrid, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Gift a card — HNW' };

export default function GiftACard() {
  return (
    <div>
      <PageHero image={IMG.familyHome} priority eyebrow="Gifting" title="Gift an HNW membership" description="Give parents, friends or colleagues a year of easier healthcare. They activate the card in their own account, so their records stay private." />
      <Section>
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_420px]">
          <FeatureGrid cols={2} items={[
            { icon: Gift, title: 'Choose a card', text: 'Pick Oxygen, Silver, Gold or Platinum and pay once.' },
            { icon: Mail, title: 'Send a gift code', text: 'The person receives a code by email or SMS, with your message.' },
            { icon: CalendarHeart, title: 'They activate it', text: 'The card starts when they redeem it, not when you buy it.' },
            { icon: ShieldCheck, title: 'Their data stays theirs', text: 'You won’t see their bookings or records. Membership is theirs alone.' },
          ]} />
          <div className="mx-auto w-full max-w-sm"><MembershipCard tier="PLATINUM" holder="Your loved one" number="HNW •••• •••• GIFT" /></div>
        </div>
      </Section>
      <Section tone="soft" title="Gifting opens soon" description="Buying and redeeming gift cards is the next part of membership to be built. Leave your details and we’ll let you know when it is ready.">
        <Notice tone="info" className="mb-6 max-w-3xl">No payment is taken here. Corporate gifting for teams is handled through <a href="/corporate-membership" className="underline">corporate membership</a>.</Notice>
        <div className="max-w-3xl rounded-3xl bg-white p-6 shadow-card ring-1 ring-navy-100/60 sm:p-8">
          <EnquiryForm kind="GIFTING" submitLabel="Notify me" messageLabel="Who would you like to gift a card to? (optional)" doneText='We’ll email you when gifting opens.' />
        </div>
      </Section>
    </div>
  );
}

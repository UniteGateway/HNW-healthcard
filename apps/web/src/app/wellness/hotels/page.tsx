'use client';
import { OfferList } from '@/components/offers-ui';
import { WellPage } from '@/components/wellness-ui';

export default function Hotels() {
  return <WellPage title="Hotels" description="Family stays and hotels near hospitals for people travelling for care." wide><OfferList kinds={['HOTEL']} /></WellPage>;
}

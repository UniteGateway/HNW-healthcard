'use client';
import { OfferList } from '@/components/offers-ui';
import { WellPage } from '@/components/wellness-ui';

export default function TravelOffers() {
  return <WellPage title="Wellness retreats & experiences" description="Yoga retreats, Ayurveda stays, spas and fitness studios." wide><OfferList kinds={['RETREAT', 'SPA', 'GYM']} /></WellPage>;
}

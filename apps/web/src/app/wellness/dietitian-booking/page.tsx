'use client';
import Link from 'next/link';
import { Building2, Salad, Stethoscope, Video } from 'lucide-react';
import { Card, CardBody, Notice, buttonClass } from '@hnw/ui';
import { WellPage, WellSafety } from '@/components/wellness-ui';

const ROUTES = [
  { icon: Video, title: 'Talk to a doctor online', text: 'Start with a general physician for weight, blood sugar or cholesterol concerns. They can refer you to a dietitian.', href: '/telemedicine/available-doctors?specialty=general-medicine', cta: 'See doctors online' },
  { icon: Stethoscope, title: 'Hormone or diabetes specialist', text: 'For diabetes, thyroid or PCOS, an endocrinologist can guide diet alongside treatment.', href: '/hospitals?specialty=endocrinology', cta: 'Find endocrinology OPD' },
  { icon: Building2, title: 'Hospital nutrition clinic', text: 'Many hospitals run dietitian clinics in their OPD. Book a slot at a hospital near you.', href: '/hospitals', cta: 'Search hospitals' },
];

export default function DietitianBooking() {
  return (
    <WellPage title="See a dietitian" description="Personal diet advice should come from a qualified professional. Here’s how to reach one through HNW.">
      <div className="grid gap-4 md:grid-cols-3">
        {ROUTES.map((r) => (
          <Card key={r.title}><CardBody className="flex h-full flex-col gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><r.icon className="h-5 w-5" /></span>
            <h2 className="font-semibold text-navy">{r.title}</h2>
            <p className="flex-1 text-sm text-slate-600">{r.text}</p>
            <Link href={r.href} className={buttonClass({ variant: 'primary', size: 'sm' })}>{r.cta}</Link>
          </CardBody></Card>
        ))}
      </div>
      <Card><CardBody className="flex flex-wrap items-center gap-4">
        <Salad className="h-8 w-8 text-emerald-600" aria-hidden />
        <div className="flex-1"><p className="font-semibold text-navy">Bring your wellness summary</p><p className="text-sm text-slate-600">Your nutrition check, weight trend and meal preferences help the dietitian. You choose what to share.</p></div>
        <Link href="/wellness/bmi-trends" className="text-sm font-semibold text-orange-600 hover:underline">Open weight trends</Link>
      </CardBody></Card>
      <Notice tone="info">HNW doesn’t list dietitians separately yet; a dedicated dietitian network will be added once partner dietitians are verified.</Notice>
      <WellSafety />
    </WellPage>
  );
}

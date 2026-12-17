'use client';
import { Building2, HeartPulse, School, Droplets } from 'lucide-react';
import { Card, CardBody, CardHeader, Notice } from '@hnw/ui';
import { EnquiryForm } from '@/components/site-ui';
import { CommPage } from '@/components/community-ui';

const AREAS = [
  { icon: HeartPulse, title: 'Free health camps', text: 'Fund BP, sugar, eye and dental screening camps in underserved areas, run by verified hospitals and clinics.' },
  { icon: School, title: 'School health', text: 'Support BSquare screenings and healthy-habit talks in government and low-fee schools, with parental consent.' },
  { icon: Droplets, title: 'Blood drives', text: 'Sponsor voluntary blood donation drives with licensed blood centres.' },
  { icon: Building2, title: 'Employee volunteering', text: 'Give your teams structured volunteering days at camps and drives.' },
];

export default function Csr() {
  return (
    <CommPage open title="CSR partnerships" description="Companies can fund community health programmes under Schedule VII of the Companies Act, 2013 (promoting health care, including preventive health care).">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {AREAS.map((a) => <Card key={a.title}><CardBody className="space-y-2"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-violet-50 text-violet-700"><a.icon className="h-5 w-5" /></span><h2 className="font-semibold text-navy">{a.title}</h2><p className="text-sm text-slate-600">{a.text}</p></CardBody></Card>)}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card><CardHeader title="How it works" /><CardBody>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>Tell us your focus areas, cities and budget.</li>
            <li>We propose a programme with verified partners and clear outcomes.</li>
            <li>Your CSR committee approves it; funds go through your implementing agency as the rules require.</li>
            <li>You get reports with aggregate numbers only — never individual health data.</li>
          </ol>
          <Notice tone="info" className="mt-4">HNW isn’t yet registered as a CSR implementing agency (Form CSR-1). Programmes run through registered partner agencies until it is.</Notice>
        </CardBody></Card>
        <Card><CardHeader title="Talk to us about CSR" /><CardBody><EnquiryForm kind="CONTACT" initialTopic="PARTNERSHIP" messageLabel="Tell us about your CSR goals" submitLabel="Send enquiry" doneText="Thanks — our partnerships team will contact you." /></CardBody></Card>
      </div>
    </CommPage>
  );
}

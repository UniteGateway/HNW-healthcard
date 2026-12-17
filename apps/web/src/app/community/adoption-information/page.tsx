'use client';
import { ExternalLink, Phone, ShieldAlert } from 'lucide-react';
import { Card, CardBody, CardHeader, Notice } from '@hnw/ui';
import { ADOPTION_RESOURCES } from '@hnw/validation';
import { CommPage } from '@/components/community-ui';

const STEPS = ['Register on CARINGS, CARA’s online system, and upload the documents it asks for.', 'A Specialised Adoption Agency (or DCPU) carries out a home study.', 'You are referred a child through CARINGS according to your seniority — never through private contact.', 'After acceptance, the District Magistrate issues the adoption order.', 'The agency carries out follow-up visits after adoption.'];

export default function AdoptionInformation() {
  return (
    <CommPage open title="Adoption information" description="General information about legal adoption in India, and where to go for help.">
      <Notice tone="warning" title="HNW does not arrange adoptions">HNW gives information and links to the authorities only. We never match children with families, pass on details of children, or put people in touch privately. Adoption outside the legal process is a crime under the Juvenile Justice Act, 2015.</Notice>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="The legal process, in brief" description="Under the Juvenile Justice Act, 2015 and the Adoption Regulations, 2022." /><CardBody>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
          <p className="mt-3 text-xs text-slate-500">Rules change; always check CARA’s website for the current process.</p>
        </CardBody></Card>
        <Card><CardHeader title="Where to go" /><CardBody className="space-y-3">
          {ADOPTION_RESOURCES.map((r) => (
            <a key={r.name} href={r.url} target={r.url.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="flex gap-3 rounded-2xl bg-soft p-3 hover:bg-violet-50">
              {r.url.startsWith('tel:') ? <Phone className="mt-0.5 h-5 w-5 text-violet-700" /> : <ExternalLink className="mt-0.5 h-5 w-5 text-violet-700" />}
              <span><span className="font-semibold text-navy">{r.name}</span><span className="block text-sm text-slate-600">{r.note}</span></span>
            </a>
          ))}
        </CardBody></Card>
      </div>
      <Card><CardBody className="flex gap-3 text-sm text-slate-700"><ShieldAlert className="h-5 w-5 shrink-0 text-rose-600" /><p>If you know of a child who needs care and protection, or of a child being offered for adoption privately, call the Child Helpline <a href="tel:1098" className="font-semibold underline">1098</a> or the police on <a href="tel:112" className="font-semibold underline">112</a>. You can also <a href="/community/safety-reporting" className="font-semibold underline">report it to HNW</a>.</p></CardBody></Card>
    </CommPage>
  );
}

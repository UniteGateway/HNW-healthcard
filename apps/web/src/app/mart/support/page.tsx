'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { ChevronDown, LifeBuoy } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { useMartOrders } from '@/lib/mart';
import { MartShell } from '@/components/mart-ui';

const FAQ: Array<[string, string]> = [
  ['When will my order arrive?', 'Each seller shows their dispatch time on the product page. After dispatch, delivery usually takes 2–6 days. Track each parcel from My orders.'],
  ['Can I cancel?', 'Yes, free of charge until the seller ships. The full amount goes back to your original payment method, usually within 5–7 working days.'],
  ['How do returns work?', 'Most items can be returned within their return window. Food and supplements can be returned only if damaged, wrong or expired. Sellers decide within 3 working days.'],
  ['Who sells on HNWmart?', 'Independent sellers whose business and GST registration HNW has checked. Food sellers also need an FSSAI licence.'],
  ['Are these products medicines?', 'No. HNWmart sells food, nutrition, fitness and everyday products only. Medicines are sold only through HNW Pharmacy, under pharmacy rules. Products cannot claim to cure or treat any disease.'],
  ['What if something goes wrong?', 'Raise a request below. If you’re not satisfied, you can file a grievance; it is acknowledged within 48 hours and resolved within 30 days.'],
];

function Form() {
  const me = useMe().data;
  const preset = useSearchParams().get('order') ?? '';
  const orders = useMartOrders(!!me);
  const [ref, setRef] = useState(preset);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const m = useMutation({ mutationFn: () => api<{ id: string; code: string }>('/support/tickets', { method: 'POST', body: { kind: 'TICKET', category: 'SHOP_ORDER', subject, message, reference: ref || undefined } }) });
  if (!me) return <p className="text-sm text-slate-600"><Link href="/login?next=/mart/support" className="text-orange-600 underline">Sign in</Link> to raise a request about an order.</p>;
  if (m.data) return <Notice tone="success">Request {m.data.code} raised. Follow it in <Link href={`/support/tickets/${m.data.id}`} className="underline">Help & support</Link>.</Notice>;
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Order" htmlFor="ord"><Select id="ord" value={ref} onChange={(e) => setRef(e.target.value)}><option value="">Not about a specific order</option>{(orders.data ?? []).map((o) => <option key={o.id} value={o.code}>{o.code} · {o.seller.displayName}</option>)}{preset && !(orders.data ?? []).some((o) => o.code === preset) && <option value={preset}>{preset}</option>}</Select></Field>
      <Field label="Subject" htmlFor="sub" required><Input id="sub" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} /></Field>
      <Field label="What happened?" htmlFor="msg" required hint="Please don’t include card numbers or passwords."><Textarea id="msg" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} /></Field>
      {m.error && <p role="alert" className="text-sm text-rose-700">{(m.error as Error).message}</p>}
      <Button type="submit" variant="accent" disabled={subject.trim().length < 5 || message.trim().length < 10 || m.isPending}>Send request</Button>
    </form>
  );
}

export default function MartSupport() {
  return (
    <MartShell title="HNWmart help" description="Answers to common questions, and a direct line to our support team.">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-2">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-navy">{q}<ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden /></summary>
              <p className="mt-2 text-sm text-slate-600">{a}</p>
            </details>
          ))}
          <p className="pt-2 text-sm text-slate-500">More: <Link href="/mart/returns" className="text-orange-600 hover:underline">Returns</Link> · <Link href="/mart/shipping" className="text-orange-600 hover:underline">Shipping</Link> · <Link href="/mart/payments" className="text-orange-600 hover:underline">Payments</Link> · <Link href="/support/grievance-tracker" className="text-orange-600 hover:underline">Grievances</Link></p>
        </div>
        <Card className="h-fit"><CardHeader title={<span className="inline-flex items-center gap-2"><LifeBuoy className="h-5 w-5 text-orange-600" /> Contact support</span>} description="We reply within one working day." /><CardBody><Suspense fallback={<LoadingBlock rows={3} />}><Form /></Suspense></CardBody></Card>
      </div>
    </MartShell>
  );
}

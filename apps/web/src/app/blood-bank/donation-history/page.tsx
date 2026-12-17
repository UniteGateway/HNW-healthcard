'use client';
import Link from 'next/link';
import { Droplets, Printer } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, LoadingBlock, Stat, Table, Td, buttonClass } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { useDonor } from '@/lib/blood';
import { GroupChip, MemberPage } from '@/components/blood-ui';

function History() {
  const q = useDonor();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const d = q.data?.donor;
  if (!d) return <EmptyState icon={<Droplets className="h-8 w-8" />} title="No donations yet" action={<Link href="/blood-bank/donor-registration" className={buttonClass({ variant: 'accent', size: 'sm' })}>Register as a donor</Link>} />;
  const list = q.data?.donations ?? [];
  const ml = list.reduce((a, x) => a + x.volumeMl, 0);
  const last = list[0];
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Donations" value={list.length} accent="red" icon={<Droplets className="h-5 w-5" />} />
        <Stat label="Blood given" value={`${(ml / 1000).toFixed(2)} L`} accent="orange" />
        <Stat label="Patients helped (up to)" value={list.length * 3} accent="green" hint="Each donation can be split into 3 components" />
        <Stat label="Next whole-blood donation" value={d.permanentlyDeferred ? '—' : d.canBookNow ? 'Now' : fmtDate(d.nextEligible.WHOLE_BLOOD)} accent="navy" />
      </div>
      {list.length === 0 ? <EmptyState title="No donations recorded yet" description="Your donations appear here once the blood centre records them." action={<Link href="/blood-bank/donation-appointment" className={buttonClass({ variant: 'accent', size: 'sm' })}>Book a donation</Link>} /> : (
        <Card><Table head={['Date', 'Centre', 'Bag', 'Type', 'Volume', 'Tests']}>
          {list.map((x) => (
            <tr key={x.id}>
              <Td>{fmtDate(x.donatedAt)}</Td><Td>{x.drive ? `${x.drive} (${x.bank})` : x.bank}<span className="block text-xs text-slate-500">{x.city}</span></Td><Td className="font-mono text-xs">{x.bagNumber}</Td>
              <Td>{x.kind === 'APHERESIS' ? 'Platelets' : 'Whole blood'}</Td><Td>{x.volumeMl} ml</Td>
              <Td>{x.result === 'CLEAR' ? <Badge tone="success">Tests clear</Badge> : x.result === 'PENDING' ? <Badge tone="warning">Testing</Badge> : <Badge tone="info">Please contact the centre</Badge>}</Td>
            </tr>
          ))}
        </Table></Card>
      )}
      {last && (
        <section aria-label="Donor certificate" className="print-area">
          <Card className="overflow-hidden"><CardBody className="relative space-y-3 bg-gradient-to-br from-white to-rose-50 p-8 text-center">
            <div className="mx-auto w-fit"><GroupChip group={d.bloodGroup} size="lg" /></div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-600">Certificate of appreciation</p>
            <h2 className="text-2xl font-semibold text-navy">{d.name}</h2>
            <p className="text-slate-600">has voluntarily donated blood {list.length} time{list.length === 1 ? '' : 's'}, most recently on {fmtDate(last.donatedAt)} at {last.bank}.</p>
            <p className="font-mono text-xs text-slate-500">Donor {d.donorCode}{d.isDemo ? ' · Sample' : ''}</p>
            <Button variant="secondary" size="sm" className="print:hidden" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print certificate</Button>
          </CardBody></Card>
        </section>
      )}
      <p className="text-xs text-slate-500">If a test needs follow-up, the blood centre contacts you privately. Results are never shown to HNW staff.</p>
    </div>
  );
}
export default function DonationHistory() {
  return <MemberPage title="My donations" description="Every donation you’ve made through HNW, with test status."><RequireAuth>{() => <History />}</RequireAuth></MemberPage>;
}

'use client';
import { Printer } from 'lucide-react';
import { Button, Card, CardBody, CardHeader } from '@hnw/ui';
import { StayPage } from '@/components/stay-page';
import { BillView, MyStays } from '@/components/stay-ui';
import { fmtDateTime } from '@/lib/format';

export default function BillingPage() {
  return (
    <StayPage
      title="Hospital bills"
      description="Itemised charges from your hospital stays, what has been paid and what is left. You pay the hospital directly."
      page="/hospitals/billing"
      list={<MyStays page="/hospitals/billing" filter={(r) => !!r.admittedAt} />}
      render={(s) => (
        <Card>
          <CardHeader title={s.bill.finalisedAt ? 'Final bill' : 'Running bill'} description={s.bill.finalisedAt ? `Issued ${fmtDateTime(s.bill.finalisedAt)}` : 'Charges so far'} action={<Button size="sm" variant="secondary" className="print:hidden" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" /> Print</Button>} />
          <CardBody><BillView bill={s.bill} booking={s.booking} /></CardBody>
        </Card>
      )}
    />
  );
}

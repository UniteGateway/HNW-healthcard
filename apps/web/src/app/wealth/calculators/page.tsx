'use client';
import { useState } from 'react';
import { Card, CardBody, CardHeader, Field, Input, Notice, cn } from '@hnw/ui';
import { fdMaturity, lifeCoverNeed, loanTotals, sipFutureValue } from '@hnw/validation';
import { SplitBar, WealthPage, inr, inrShort, toPaise } from '@/components/wealth-ui';

const TABS = [['EMI', 'Loan EMI'], ['SIP', 'SIP growth'], ['FD', 'Fixed deposit'], ['COVER', 'Life cover need']] as const;
const bps = (s: string) => Math.round(Number(s || 0) * 100);

function Num({ id, label, value, set, hint }: { id: string; label: string; value: string; set: (v: string) => void; hint?: string }) {
  return <Field label={label} htmlFor={id} hint={hint}><Input id={id} inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} /></Field>;
}
function Big({ label, value }: { label: string; value: string }) {
  return <div><p className="text-sm text-slate-500">{label}</p><p className="text-3xl font-bold text-navy">{value}</p></div>;
}

export default function Calculators() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('EMI');
  const [a, setA] = useState('500000'); const [r, setR] = useState('11'); const [m, setM] = useState('36'); const [fee, setFee] = useState('1');
  const [sip, setSip] = useState('5000'); const [sr, setSr] = useState('10'); const [sy, setSy] = useState('10');
  const [fd, setFd] = useState('100000'); const [fr, setFr] = useState('7'); const [fm, setFm] = useState('24');
  const [inc, setInc] = useState('1200000'); const [loans, setLoans] = useState('500000'); const [sav, setSav] = useState('300000');
  const t = loanTotals(toPaise(a), bps(r), Number(m) || 1, bps(fee));
  const sipFv = sipFutureValue(toPaise(sip), bps(sr), (Number(sy) || 1) * 12), sipIn = toPaise(sip) * (Number(sy) || 1) * 12;
  const fdV = fdMaturity(toPaise(fd), bps(fr), Number(fm) || 1);
  const cover = lifeCoverNeed(toPaise(inc), toPaise(loans), toPaise(sav));
  return (
    <WealthPage open title="Calculators" description="Quick illustrations. Real rates and returns come from the provider, and market returns are never guaranteed.">
      <div className="space-y-6">
        <div role="tablist" className="flex flex-wrap gap-2">
          {TABS.map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('rounded-full px-4 py-2 text-sm font-medium', tab === k ? 'bg-navy text-white' : 'bg-white ring-1 ring-navy-100')}>{l}</button>)}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="Your numbers" /><CardBody className="grid gap-4 sm:grid-cols-2">
            {tab === 'EMI' && <><Num id="a" label="Loan amount (₹)" value={a} set={setA} /><Num id="r" label="Interest (% a year)" value={r} set={setR} /><Num id="m" label="Tenure (months)" value={m} set={setM} /><Num id="f" label="Processing fee (%)" value={fee} set={setFee} /></>}
            {tab === 'SIP' && <><Num id="s" label="Monthly SIP (₹)" value={sip} set={setSip} /><Num id="sr" label="Assumed return (% a year)" value={sr} set={setSr} hint="An assumption, not a promise" /><Num id="sy" label="Years" value={sy} set={setSy} /></>}
            {tab === 'FD' && <><Num id="fd" label="Deposit (₹)" value={fd} set={setFd} /><Num id="fr" label="Interest (% a year)" value={fr} set={setFr} /><Num id="fm" label="Tenure (months)" value={fm} set={setFm} /></>}
            {tab === 'COVER' && <><Num id="in" label="Yearly income (₹)" value={inc} set={setInc} /><Num id="lo" label="Loans outstanding (₹)" value={loans} set={setLoans} /><Num id="sv" label="Savings & investments (₹)" value={sav} set={setSav} /></>}
          </CardBody></Card>
          <Card><CardHeader title="Result" /><CardBody className="space-y-5">
            {tab === 'EMI' && <><Big label="Monthly EMI" value={inr(t.emiPaise)} /><SplitBar parts={[{ label: 'Principal', value: toPaise(a), color: '#102A46' }, { label: 'Interest', value: t.interestPaise, color: '#F07828' }]} /><p className="text-sm text-slate-600">Total repaid {inr(t.totalPaise)}, plus a fee of {inr(t.feePaise)}.</p></>}
            {tab === 'SIP' && <><Big label={`Could grow to (at ${sr}% a year)`} value={inrShort(sipFv)} /><SplitBar parts={[{ label: 'You invest', value: sipIn, color: '#102A46' }, { label: 'Assumed growth', value: Math.max(0, sipFv - sipIn), color: '#D5B06B' }]} /><Notice tone="warning">Mutual fund returns go up and down. This is an illustration with a steady return, which real markets never give.</Notice></>}
            {tab === 'FD' && <><Big label="Maturity value" value={inr(fdV)} /><SplitBar parts={[{ label: 'Deposit', value: toPaise(fd), color: '#102A46' }, { label: 'Interest', value: fdV - toPaise(fd), color: '#D5B06B' }]} /><p className="text-sm text-slate-600">Compounded quarterly, before tax. Interest is taxable at your slab rate.</p></>}
            {tab === 'COVER' && <><Big label="Rough term cover to consider" value={inrShort(cover)} /><p className="text-sm text-slate-600">A common rule of thumb: 10 times yearly income, plus loans, less savings. Your real need depends on dependants and goals — a SEBI-registered adviser can help.</p></>}
          </CardBody></Card>
        </div>
      </div>
    </WealthPage>
  );
}

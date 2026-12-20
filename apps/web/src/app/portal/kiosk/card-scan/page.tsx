'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreditCard, ScanLine, ShieldCheck } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, Notice } from '@hnw/ui';
import { ScanButton } from '@/components/qr-scanner';
import { api, ApiError } from '@/lib/api';
import { KioskHeader, LiveKioskGate, useKiosk, type Session } from '@/components/kiosk-ui';
import { LinkButton } from '@/components/link-button';

const CONSENT = [
  'Your readings are saved to your own HNW record. Only you can see them later.',
  'The operator sees your readings only during this visit, to talk you through them.',
  'These are screening checks, not a diagnosis. If anything is outside the usual range, we may suggest you see a doctor — you decide whether and where.',
  'Your readings are never shared with sellers, banks, insurers or advertisers.',
];

function Scan() {
  const { kiosk } = useKiosk();
  const router = useRouter();
  const qc = useQueryClient();
  const [card, setCard] = useState('');
  const [consent, setConsent] = useState(false);
  const [adult, setAdult] = useState(false);
  const start = useMutation({
    mutationFn: () => api<Session>('/kiosk/sessions', { body: { kioskId: kiosk!.id, card: card.trim(), memberConsent: consent, adultConfirmed: adult } }),
    onSuccess: (s) => { qc.invalidateQueries({ queryKey: ['kiosk'] }); router.push(`/portal/kiosk/vital-capture?session=${s.id}`); },
  });
  const err = start.error instanceof ApiError ? start.error : null;
  const notMember = err?.status === 400 && /not active/.test(err.message);
  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <Card>
        <CardHeader title="1. Identify the member" description="Scan the QR on their HNW card or app with the kiosk scanner, or type the card number." />
        <CardBody className="space-y-5">
          <ScanButton label="Scan card with camera" onResult={setCard} />
                    <Field label="Card QR or card number" htmlFor="card" hint="A handheld scanner types the QR code into this box.">
            <div className="relative"><ScanLine className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" /><Input id="card" autoFocus autoComplete="off" value={card} onChange={(e) => setCard(e.target.value)} className="pl-10 font-mono" placeholder="Scan or type" /></div>
          </Field>
          <fieldset className="space-y-3 rounded-2xl bg-soft p-4">
            <legend className="px-1 text-sm font-semibold text-navy">2. Read this to the member and ask them to agree</legend>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{CONSENT.map((c) => <li key={c}>{c}</li>)}</ul>
            <label className="flex items-start gap-2 text-sm font-medium text-navy"><input type="checkbox" className="mt-1 h-4 w-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> The member has read this and agrees</label>
            <label className="flex items-start gap-2 text-sm font-medium text-navy"><input type="checkbox" className="mt-1 h-4 w-4" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> The member is 18 or older (children are screened only through BSquare)</label>
          </fieldset>
          {err && (
            <Notice tone={notMember ? 'warning' : 'danger'} title={err.status === 404 ? 'Card not recognised' : 'Can’t start the visit'}>
              {err.status === 404 ? 'Check the number, or ask the member to open their digital card in the HNW app.' : err.message}
              {notMember && <span className="mt-2 block"><LinkButton href="/portal/kiosk/membership-sale" size="sm" variant="secondary"><CreditCard className="h-4 w-4" /> Sell a membership</LinkButton></span>}
            </Notice>
          )}
          <Button variant="accent" size="lg" className="w-full sm:w-auto" disabled={card.trim().length < 6 || !consent || !adult} loading={start.isPending} onClick={() => start.mutate()}>Start visit</Button>
        </CardBody>
      </Card>
      <div className="space-y-4">
        <Card><CardBody className="space-y-2 text-sm text-slate-700">
          <p className="flex items-center gap-2 font-semibold text-navy"><ShieldCheck className="h-4 w-4 text-orange-600" /> What you’ll see</p>
          <p>Only the member’s masked name (like “Asha K.”) and plan. Never their phone number, address or medical history.</p>
          <p>Each scan is logged. Scanning the same card again returns the visit already open.</p>
        </CardBody></Card>
        <Card><CardBody className="space-y-2 text-sm text-slate-700">
          <p className="font-semibold text-navy">Not a member?</p>
          <p>Sell a membership first. The buyer activates it in the HNW app with the code you give them, then comes back for screening.</p>
          <LinkButton href="/portal/kiosk/membership-sale" size="sm" variant="secondary">Membership sale</LinkButton>
        </CardBody></Card>
      </div>
    </div>
  );
}

export default function CardScan() {
  return (
    <div>
      <KioskHeader title="Card scan" description="Start a screening visit from the member’s HNW card, with their consent." />
      <LiveKioskGate><Scan /></LiveKioskGate>
    </div>
  );
}

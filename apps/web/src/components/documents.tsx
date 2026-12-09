'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Button, Card, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDateTime, formatINR, humanize } from '@/lib/format';
import type { BookingDetail } from './booking-workspace';

interface ContractBody { title: string; bookingCode: string; parties: { provider: string; requester: string; facilitator: string }; sections: Array<{ heading: string; body: string }>; generatedAt: string }

export function AgreementView({ bookingId }: { bookingId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['booking', bookingId], queryFn: () => api<BookingDetail & { contract: BookingDetail['contract'] & { body: ContractBody; bodyHash: string } }>(`/bookings/${bookingId}`) });
  const accept = useMutation({ mutationFn: () => api(`/bookings/${bookingId}/contract/accept`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['booking', bookingId] }) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const b = q.data!;
  if (!b.contract) return <Notice>The agreement is generated once the provider approves the request.</Notice>;
  const c = b.contract.body;
  return (
    <Card className="p-8 print:shadow-none print:ring-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xs text-slate-500">{b.contract.number} · Booking {c.bookingCode}</p>
          <h1 className="mt-1 text-2xl font-semibold text-navy">{c.title}</h1>
        </div>
        <Button variant="secondary" size="sm" className="no-print" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
      </div>
      <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-slate-500">Provider</dt><dd className="font-medium">{c.parties.provider}</dd></div>
        <div><dt className="text-slate-500">Requester</dt><dd className="font-medium">{c.parties.requester}</dd></div>
        <div><dt className="text-slate-500">Facilitator</dt><dd>{c.parties.facilitator}</dd></div>
      </dl>
      <div className="mt-6 space-y-4">
        {c.sections.map((s) => (
          <section key={s.heading}><h2 className="font-semibold text-navy">{s.heading}</h2><p className="mt-1 text-sm text-slate-700">{s.body}</p></section>
        ))}
        <section>
          <h2 className="font-semibold text-navy">9. Compliance attestations</h2>
          <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
            {b.checklist.map((i) => <li key={i.code}>{i.label} — {i.party === 'SYSTEM' ? 'verified by HNW' : `confirmed by ${i.party.toLowerCase()}`}{i.reference ? ` (ref ${i.reference})` : ''}: {i.satisfied ? 'yes' : 'outstanding'}</li>)}
          </ul>
        </section>
      </div>
      <div className="mt-6 border-t border-navy-50 pt-4 text-sm text-slate-600">
        <p>Provider acceptance: {b.contract.providerAcceptedAt ? fmtDateTime(b.contract.providerAcceptedAt) : 'pending'}</p>
        <p>Requester acceptance: {b.contract.requesterAcceptedAt ? fmtDateTime(b.contract.requesterAcceptedAt) : 'pending'}</p>
        <p className="mt-1 break-all font-mono text-[11px] text-slate-400">Document hash (SHA-256): {b.contract.bodyHash}</p>
      </div>
      {b.actions.includes('ACCEPT_CONTRACT') && (
        <div className="no-print mt-6 flex items-center gap-3">
          <Button loading={accept.isPending} onClick={() => accept.mutate()}>I have read and accept this agreement</Button>
          {accept.error && <p className="text-sm text-danger">{(accept.error as Error).message}</p>}
        </div>
      )}
    </Card>
  );
}

interface Invoice { id: string; number: string; kind: string; issuerName: string; issuerGstin: string | null; billedToName: string; billedToGstin: string | null; placeOfSupply: string; subtotalPaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; totalPaise: number; notes: string | null; issuedAt: string; lines: Array<{ id: string; description: string; sacCode: string | null; quantity: number; unitPaise: number; amountPaise: number; taxBps: number }>; booking: { code: string } }

export function InvoiceView({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['invoice', id], queryFn: () => api<Invoice>(`/invoices/${id}`) });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} />;
  const i = q.data!;
  const title = { RECEIPT: 'Payment receipt', TAX_INVOICE: 'Tax invoice', COMMISSION_INVOICE: 'Tax invoice — marketplace fee', CREDIT_NOTE: 'Credit note' }[i.kind] ?? humanize(i.kind);
  return (
    <Card className="p-8 print:shadow-none print:ring-0">
      <div className="flex items-start justify-between">
        <div><h1 className="text-2xl font-semibold text-navy">{title}</h1><p className="font-mono text-sm text-slate-500">{i.number}</p></div>
        <Button variant="secondary" size="sm" className="no-print" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
      </div>
      <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
        <div><dt className="text-slate-500">Issued by</dt><dd className="font-medium">{i.issuerName}</dd>{i.issuerGstin && <dd className="text-xs">GSTIN {i.issuerGstin}</dd>}</div>
        <div><dt className="text-slate-500">Billed to</dt><dd className="font-medium">{i.billedToName}</dd>{i.billedToGstin && <dd className="text-xs">GSTIN {i.billedToGstin}</dd>}</div>
        <div><dt className="text-slate-500">Date · Place of supply</dt><dd>{fmtDateTime(i.issuedAt)}</dd><dd>{i.placeOfSupply}</dd></div>
      </dl>
      <table className="mt-6 w-full text-sm">
        <thead><tr className="border-b border-navy-100 text-left text-xs uppercase text-slate-500"><th className="py-2">Description</th><th>SAC</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
        <tbody>{i.lines.map((l) => <tr key={l.id} className="border-b border-navy-50"><td className="py-2">{l.description}</td><td>{l.sacCode ?? '—'}</td><td className="text-right">{l.quantity}</td><td className="text-right">{formatINR(l.unitPaise)}</td><td className="text-right">{formatINR(l.amountPaise)}</td></tr>)}</tbody>
      </table>
      <div className="ml-auto mt-4 w-64 space-y-1 text-sm">
        <p className="flex justify-between"><span>Subtotal</span><span>{formatINR(i.subtotalPaise)}</span></p>
        {i.cgstPaise > 0 && <p className="flex justify-between"><span>CGST</span><span>{formatINR(i.cgstPaise)}</span></p>}
        {i.sgstPaise > 0 && <p className="flex justify-between"><span>SGST</span><span>{formatINR(i.sgstPaise)}</span></p>}
        {i.igstPaise > 0 && <p className="flex justify-between"><span>IGST</span><span>{formatINR(i.igstPaise)}</span></p>}
        <p className="flex justify-between border-t border-navy-100 pt-1 font-semibold text-navy"><span>Total</span><span>{formatINR(i.totalPaise)}</span></p>
      </div>
      {i.notes && <p className="mt-6 text-xs text-slate-500">{i.notes}</p>}
      <p className="mt-2 text-xs text-slate-400">Booking {i.booking.code}. Computer-generated document (demo / sample data).</p>
    </Card>
  );
}

'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Receipt } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { EVENT_KIND_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { STATUS_TONE, WealthPage, inr, type Product } from '@/components/wealth-ui';

interface Ev { id: string; kind: keyof typeof EVENT_KIND_LABEL; amountPaise: number; reference: string; at: string; partner: string }
interface Lead { id: string; code: string; status: string; createdAt: string; expiresAt: string; product: Product | null }
const IN = new Set(['DISBURSED', 'CLAIM_SETTLED']);

export default function Transactions() {
  const qc = useQueryClient();
  const ev = useQuery({ queryKey: ['wealth', 'events'], queryFn: () => api<Ev[]>('/wealth/transactions') });
  const leads = useQuery({ queryKey: ['wealth', 'leads'], queryFn: () => api<Lead[]>('/wealth/leads') });
  const wd = useMutation({ mutationFn: (id: string) => api(`/wealth/leads/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }) });
  return (
    <WealthPage title="Transactions" description="Money that moved between you and your partners, as they reported it — and who can contact you.">
      <div className="space-y-6">
        <Notice tone="info">HNW doesn’t hold or move your money. Loans are paid by the lender to your bank; premiums and fees go straight to the partner.</Notice>
        <Card>
          <CardHeader title="Activity" />
          {ev.isLoading ? <LoadingBlock rows={3} /> : ev.error ? <ErrorState error={ev.error} /> : !ev.data!.length ? <EmptyState icon={<Receipt className="h-8 w-8" />} title="No activity yet" description="Disbursals, premiums and claim payments appear here." /> : (
            <Table head={['Date', 'What', 'Partner', 'Reference', 'Amount']}>
              {ev.data!.map((e) => (
                <tr key={e.id}>
                  <Td>{fmtDate(e.at)}</Td>
                  <Td><span className="flex items-center gap-2">{IN.has(e.kind) ? <ArrowDownLeft className="h-4 w-4 text-emerald-600" /> : <ArrowUpRight className="h-4 w-4 text-slate-400" />}{EVENT_KIND_LABEL[e.kind]}</span></Td>
                  <Td>{e.partner}</Td>
                  <Td className="font-mono text-xs">{e.reference}</Td>
                  <Td className={IN.has(e.kind) ? 'font-semibold text-emerald-700' : 'font-semibold text-navy'}>{IN.has(e.kind) ? '+' : '−'}{inr(e.amountPaise)}</Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Callback requests" description="Partners can see your contact details only while a request is open, for up to 30 days." />
          {leads.isLoading ? <LoadingBlock rows={2} /> : leads.error ? <ErrorState error={leads.error} /> : !leads.data!.length ? <p className="p-6 text-sm text-slate-500">No callback requests.</p> : (
            <Table head={['Request', 'Product', 'Status', 'Until', '']}>
              {leads.data!.map((l) => (
                <tr key={l.id}>
                  <Td className="font-mono text-xs">{l.code}</Td>
                  <Td>{l.product?.name}<span className="block text-xs text-slate-500">{l.product?.partner.name}</span></Td>
                  <Td><Badge tone={STATUS_TONE[l.status]}>{l.status.charAt(0) + l.status.slice(1).toLowerCase()}</Badge></Td>
                  <Td>{fmtDate(l.expiresAt)}</Td>
                  <Td>{['NEW', 'CONTACTED'].includes(l.status) && <Button size="sm" variant="ghost" loading={wd.isPending && wd.variables === l.id} onClick={() => wd.mutate(l.id)}>Withdraw</Button>}</Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </WealthPage>
  );
}

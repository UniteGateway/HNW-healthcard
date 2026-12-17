'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { Button, Card, CardBody, EmptyState, ErrorState, Field, LoadingBlock, Modal, Notice, PageHeader, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { TestOrderCard } from '@/components/test-order-ui';
import type { TestOrder } from '../console-data';

export default function DoctorTestOrders() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['doctor', 'test-orders'], queryFn: () => api<TestOrder[]>('/doctor/test-orders') });
  const [cancelling, setCancelling] = useState<TestOrder | null>(null);
  const [reason, setReason] = useState('');
  const cancel = useMutation({
    mutationFn: () => api(`/doctor/test-orders/${cancelling!.id}/cancel`, { body: { reason } }),
    onSuccess: () => { setCancelling(null); setReason(''); qc.invalidateQueries({ queryKey: ['doctor'] }); },
  });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Doctor console" title="Test orders" description="Tests you ordered after a visit. Patients book them at any lab they choose with the order reference." />
      <Notice tone="info">To order tests, open the consultation or OPD visit and use <strong>Order tests</strong>. Orders are valid for 30 days. Scans always need a clinical reason, which the lab sees.</Notice>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data!.length === 0 ? (
        <EmptyState icon={<FlaskConical className="h-8 w-8" />} title="No test orders yet" description="Orders you write from a consultation will appear here." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {q.data!.map((o) => (
            <Card key={o.id}>
              <CardBody>
                <TestOrderCard order={o} showPatient />
                {o.status === 'ISSUED' && <div className="mt-3 flex justify-end"><Button size="sm" variant="ghost" onClick={() => setCancelling(o)}>Cancel order</Button></div>}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!cancelling} onClose={() => setCancelling(null)} title={`Cancel ${cancelling?.code}?`}>
        <p className="text-sm text-slate-600">The patient is told straight away and labs will no longer accept it. Issued {cancelling && fmtDate(cancelling.issuedAt)}.</p>
        <Field label="Reason" htmlFor="to-reason" required className="mt-3"><Textarea id="to-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
        {cancel.error && <Notice tone="danger" className="mt-3">{(cancel.error as Error).message}</Notice>}
        <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setCancelling(null)}>Keep</Button><Button variant="danger" disabled={reason.trim().length < 3} loading={cancel.isPending} onClick={() => cancel.mutate()}>Cancel order</Button></div>
      </Modal>
    </div>
  );
}

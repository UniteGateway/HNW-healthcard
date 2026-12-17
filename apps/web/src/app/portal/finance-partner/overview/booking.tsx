'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Field, Input, Modal, Notice, Select, Textarea } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { useFinOrg } from '@/components/finance-partner-ui';
import { STATUS_TONE } from '@/components/wealth-ui';

export function ManageBooking({ b }: { b: { id: string; status: string; preferredDate: string } }) {
  const { org } = useFinOrg();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ status: b.status === 'REQUESTED' ? 'CONFIRMED' : 'COMPLETED', at: `${b.preferredDate.slice(0, 10)}T10:00`, note: '' });
  const m = useMutation({ mutationFn: () => api(`/orgs/${org.id}/finance/bookings/${b.id}`, { method: 'POST', body: { status: f.status, scheduledAt: f.status === 'CONFIRMED' ? new Date(f.at).toISOString() : undefined, note: f.note } }), onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ['fin', org.id] }); } });
  return (
    <>
      <span className="flex items-center gap-2"><Badge tone={STATUS_TONE[b.status]}>{b.status.toLowerCase()}</Badge><Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Update</Button></span>
      <Modal open={open} onClose={() => setOpen(false)} title="Update session" footer={<Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save</Button>}>
        <div className="space-y-3">
          <Field label="Status" htmlFor="bs"><Select id="bs" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="CONFIRMED">Confirm a time</option><option value="COMPLETED">Session held</option><option value="CANCELLED">Cancel</option></Select></Field>
          {f.status === 'CONFIRMED' && <Field label="Date and time" htmlFor="bt"><Input id="bt" type="datetime-local" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} /></Field>}
          <Field label="Note to the member" htmlFor="bn"><Textarea id="bn" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Video link will be sent by SMS" /></Field>
          {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
        </div>
      </Modal>
    </>
  );
}

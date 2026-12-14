'use client';
import { useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Field, Modal, Notice, Textarea } from '@hnw/ui';
import { can, type AdminPermission } from '@hnw/validation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';

export function useCan(p: AdminPermission) {
  const me = useMe();
  return can(me.data?.platformRole, p);
}

const STATE_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = { ACTIVE: 'success', VERIFIED: 'success', DEACTIVATED: 'warning', PENDING: 'warning', DRAFT: 'neutral', DISABLED: 'danger', SUSPENDED: 'danger', REJECTED: 'danger', DELETED: 'neutral', SUCCEEDED: 'success', COMPLETED: 'success', REPORTED: 'success', CHECKED_IN: 'info', BOOKED: 'info', CONFIRMED: 'info', FAILED: 'danger', CANCELLED: 'neutral', NO_SHOW: 'warning', EXPIRED: 'neutral', DECLINED: 'neutral', REFUNDED: 'warning', CREATED: 'neutral', OPEN: 'warning', REVIEWED: 'success' };
export function StateBadge({ state }: { state: string }) {
  return <Badge tone={STATE_TONE[state] ?? 'info'}>{state.charAt(0) + state.slice(1).toLowerCase().replace(/_/g, ' ')}</Badge>;
}

/** A button that asks for a written reason (kept in the audit log) before calling the API. */
export function ReasonAction({ label, title, description, endpoint, body, invalidate, variant = 'secondary', confirmLabel, children }: {
  label: ReactNode; title: string; description?: ReactNode; endpoint: string; body?: Record<string, unknown>; invalidate: unknown[][]; variant?: 'secondary' | 'danger' | 'accent' | 'ghost'; confirmLabel?: string; children?: ReactNode;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const m = useMutation({
    mutationFn: () => api(endpoint, { body: { ...body, reason } }),
    onSuccess: () => { invalidate.forEach((k) => qc.invalidateQueries({ queryKey: k })); setOpen(false); setReason(''); },
  });
  return (
    <>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)}>{label}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          {description && <div className="text-sm text-slate-600">{description}</div>}
          {children}
          <Field label="Reason (kept in the audit log)" htmlFor="ra-reason" required><Textarea id="ra-reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
          <div className="flex gap-2"><Button type="submit" variant={variant === 'danger' ? 'danger' : 'accent'} loading={m.isPending} disabled={reason.trim().length < 5}>{confirmLabel ?? 'Confirm'}</Button><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
        </form>
      </Modal>
    </>
  );
}

export const pct = (n: number) => `${n.toFixed(1)}%`;

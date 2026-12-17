'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { CHILD_CONSENT_INFO, CHILD_CONSENT_PURPOSES, RELATIONSHIP_LABEL, type ChildConsentPurpose } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useChildPart, type ChildView } from '@/lib/bsquare';
import { BsqPage } from '@/components/bsquare-ui';

interface Consents { child: ChildView; version: string; active: ChildConsentPurpose[]; history: Array<{ id: string; purpose: ChildConsentPurpose; version: string; relationship: string; grantedAt: string; withdrawnAt: string | null }> }

function Panel({ child }: { child: ChildView }) {
  const qc = useQueryClient();
  const q = useChildPart<Consents>(child.id, 'consents');
  const [confirmClose, setConfirmClose] = useState(false);
  const done = () => qc.invalidateQueries({ queryKey: ['bsq'] });
  const grant = useMutation({ mutationFn: (p: ChildConsentPurpose) => api(`/bsq/children/${child.id}/consents`, { method: 'POST', body: { purposes: [p], relationship: child.relationship, declaration: true } }), onSuccess: done });
  const withdraw = useMutation({ mutationFn: (p: ChildConsentPurpose) => api(`/bsq/children/${child.id}/consents/${p}`, { method: 'DELETE' }), onSuccess: done });
  if (q.isLoading || !q.data) return <LoadingBlock rows={4} />;
  const active = new Set(q.data.active);
  const err = (grant.error ?? withdraw.error) as ApiError | null;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        {CHILD_CONSENT_PURPOSES.map((p) => {
          const on = active.has(p);
          const info = CHILD_CONSENT_INFO[p];
          return (
            <Card key={p} className={on ? 'ring-1 ring-emerald-200' : ''}>
              <CardBody className="flex h-full flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-navy">{info.label}</p>
                  {on ? <Badge tone="success"><CheckCircle2 className="h-3.5 w-3.5" /> Given</Badge> : <Badge tone="neutral"><XCircle className="h-3.5 w-3.5" /> Not given</Badge>}
                </div>
                <p className="flex-1 text-sm text-slate-600">{info.text}</p>
                {p === 'PROFILE' ? (
                  confirmClose ? (
                    <div className="space-y-2 rounded-2xl bg-rose-50 p-3 text-sm text-rose-900">
                      <p>Withdrawing this closes {child.firstName}’s profile, deletes what you entered and unlinks schools. Screening records from professionals are kept only as the law requires and are no longer shown.</p>
                      <div className="flex gap-2"><Button size="sm" variant="danger" loading={withdraw.isPending} onClick={() => withdraw.mutate('PROFILE', { onSuccess: () => { localStorage.removeItem('hnw-bsq-child'); location.href = '/bsquare'; } })}>Close profile</Button><Button size="sm" variant="ghost" onClick={() => setConfirmClose(false)}>Keep it</Button></div>
                    </div>
                  ) : <Button size="sm" variant="ghost" className="self-start text-rose-700" onClick={() => setConfirmClose(true)}>Withdraw and close profile</Button>
                ) : on ? (
                  <Button size="sm" variant="secondary" className="self-start" loading={withdraw.isPending && withdraw.variables === p} onClick={() => withdraw.mutate(p)}>Withdraw</Button>
                ) : (
                  <Button size="sm" variant="primary" className="self-start" loading={grant.isPending && grant.variables === p} onClick={() => grant.mutate(p)}><ShieldCheck className="h-4 w-4" /> Give consent as {RELATIONSHIP_LABEL[child.relationship as keyof typeof RELATIONSHIP_LABEL]?.toLowerCase() ?? 'guardian'}</Button>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
      {err && <Notice tone="danger">{err.message}</Notice>}
      <Card>
        <CardHeader title="Consent history" description={`Every grant and withdrawal is kept as a record. Current wording: ${q.data.version}.`} />
        <Table head={['Consent', 'Given', 'Withdrawn', 'Version']}>
          {q.data.history.map((h) => (
            <tr key={h.id}><Td className="font-medium text-navy">{CHILD_CONSENT_INFO[h.purpose].label}</Td><Td>{fmtDateTime(h.grantedAt)}</Td><Td>{h.withdrawnAt ? fmtDateTime(h.withdrawnAt) : <span className="text-emerald-700">Active</span>}</Td><Td className="text-xs text-slate-500">{h.version}</Td></tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

export default function ParentalConsent() {
  return (
    <BsqPage title="Parental consent" description="Each use of your child’s data has its own consent. Give or withdraw any of them here, at any time.">
      {(child) => child && <Panel child={child} />}
    </BsqPage>
  );
}

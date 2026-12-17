'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { isAdmin, useMe } from '@/lib/session';
import { StatusBadge } from '@/components/status';

interface Row { id: string; status: string; scheduledFor: string; createdAt: string; completedAt: string | null; due: boolean; account: string }

export default function PrivacyRequests() {
  const qc = useQueryClient();
  const me = useMe();
  const q = useQuery({ queryKey: ['admin', 'deletions'], queryFn: () => api<Row[]>('/admin/privacy/deletions') });
  const run = useMutation({ mutationFn: () => api<{ processed: number; skipped?: number }>('/admin/privacy/deletions/process', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'deletions'] }) });
  const due = q.data?.filter((r) => r.due).length ?? 0;
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Privacy" title="Account deletion requests" description="Members can cancel within 14 days. When the period ends, personal data is erased; payment, tax and clinical records are kept without the member's name, as the law requires." />
      <Card>
        <CardHeader title={`${due} due for deletion`} description="In production this runs every night. Here an administrator runs it." action={isAdmin(me.data) ? <Button variant="danger" disabled={!due} loading={run.isPending} onClick={() => run.mutate()}>Process due requests</Button> : undefined} />
        {(run.data || run.error) && <CardBody>{run.error ? <Notice tone="danger">{(run.error as Error).message}</Notice> : <Notice tone="success">Processed {run.data!.processed} request(s){run.data!.skipped ? `, skipped ${run.data!.skipped}` : ''}.</Notice>}</CardBody>}
      </Card>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState title="No deletion requests" /> : (
        <Table head={['Account', 'Requested', 'Delete on', 'Status']}>
          {q.data!.map((r) => (
            <tr key={r.id}><Td>{r.account}</Td><Td>{fmtDateTime(r.createdAt)}</Td><Td>{fmtDate(r.scheduledFor)}{r.due && <span className="ml-2 text-xs font-semibold text-red-600">due</span>}</Td><Td><StatusBadge status={r.status} /></Td></tr>
          ))}
        </Table>
      )}
    </div>
  );
}

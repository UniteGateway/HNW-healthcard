'use client';
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { CommPage } from '@/components/community-ui';
import { useData } from '@/components/wellness-ui';

interface T { code: string; status: string; createdAt: string; event: { title: string; startsAt: string | null; location: string | null; city: string | null; isDemo: boolean } | null }

function One({ code }: { code: string }) {
  const qc = useQueryClient();
  const q = useData<T & { holder: string; qr: string }>(`/community/tickets/${code}`, 'comm');
  const cancel = useMutation({ mutationFn: () => api(`/community/tickets/${code}/cancel`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['comm'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const t = q.data!; const live = t.status === 'CONFIRMED';
  return (
    <Card className="mx-auto max-w-md overflow-hidden">
      <div className="bg-gradient-to-br from-violet-700 to-navy p-6 text-white">
        <p className="text-xs uppercase tracking-widest text-white/70">HNW event ticket</p>
        <p className="mt-1 text-xl font-semibold">{t.event?.title}</p>
        <p className="text-sm text-white/80">{t.event?.startsAt && fmtDateTime(t.event.startsAt)} · {t.event?.location ?? t.event?.city}</p>
      </div>
      <CardBody className="flex flex-col items-center gap-3 text-center">
        {live ? <QRCodeSVG value={t.qr} size={200} fgColor="#102A46" level="M" role="img" aria-label={`Ticket QR code ${t.code}`} /> : <Badge tone="neutral">Cancelled</Badge>}
        <p className="font-mono text-lg font-semibold text-navy">{t.code}</p>
        <p className="text-sm text-slate-600">{t.holder}</p>
        {live && <Button size="sm" variant="ghost" loading={cancel.isPending} onClick={() => cancel.mutate()}>Cancel and free my place</Button>}
        {cancel.error && <Notice tone="warning">{(cancel.error as ApiError).message}</Notice>}
      </CardBody>
    </Card>
  );
}

function All() {
  const code = useSearchParams().get('code');
  const q = useData<T[]>('/community/tickets', 'comm');
  return (
    <div className="space-y-6">
      {code && <One code={code} />}
      <Card><CardHeader title="All tickets" /><CardBody>
        {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length
          ? <EmptyState title="No tickets yet" description="Register for an event to get a ticket." action={<Link href="/community/events" className="font-semibold text-orange-600 underline">Browse events</Link>} />
          : <Table head={['Ticket', 'Event', 'When', 'Status']}>{q.data!.map((t) => <tr key={t.code}><Td><Link href={`/community/event-ticket?code=${t.code}`} className="font-mono font-semibold text-navy underline">{t.code}</Link></Td><Td>{t.event?.title}</Td><Td>{t.event?.startsAt ? fmtDateTime(t.event.startsAt) : '—'}</Td><Td><Badge tone={t.status === 'CONFIRMED' ? 'success' : 'neutral'}>{t.status === 'CONFIRMED' ? 'Confirmed' : 'Cancelled'}</Badge></Td></tr>)}</Table>}
      </CardBody></Card>
    </div>
  );
}

export default function EventTicket() {
  return <CommPage title="My tickets" description="Show the QR code at the event entrance."><Suspense fallback={<LoadingBlock rows={3} />}><All /></Suspense></CommPage>;
}

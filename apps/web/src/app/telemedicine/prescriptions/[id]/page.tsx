'use client';
import Link from 'next/link';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Button, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import type { RxBody } from '@/lib/tele';
import { PrescriptionView } from '@/components/tele-ui';

function Inner({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['tele', 'prescriptions'], queryFn: () => api<Array<{ id: string; consult: { id: string }; body: RxBody }>>('/tele/prescriptions') });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rx = q.data!.find((r) => r.id === id);
  if (!rx) return <Notice tone="warning">Prescription not found.</Notice>;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/telemedicine/e-prescription" className="text-sm text-slate-500 hover:text-navy">← My e-prescriptions</Link>
        <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
      </div>
      <PrescriptionView rx={rx.body} />
    </>
  );
}

export default function PrescriptionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RequireAuth>{() => <div className="mx-auto max-w-3xl space-y-4 px-4 py-8 sm:px-6"><Inner id={id} /></div>}</RequireAuth>;
}

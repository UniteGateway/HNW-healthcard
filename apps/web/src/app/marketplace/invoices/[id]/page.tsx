'use client';
import { use } from 'react';
import { RequireAuth } from '@/lib/session';
import { InvoiceView } from '@/components/documents';

export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <button className="no-print mb-4 text-sm text-slate-500 hover:underline" onClick={() => history.back()}>← Back</button>
      <RequireAuth>{() => <InvoiceView id={id} />}</RequireAuth>
    </div>
  );
}

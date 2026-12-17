'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Input } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe, isAdmin } from '@/lib/session';

/** Approve / reject / suspend with a mandatory note for negative decisions. */
export function ReviewButtons({ path, allow = ['APPROVE', 'REJECT'] }: { path: string; allow?: Array<'APPROVE' | 'REJECT' | 'SUSPEND'> }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [note, setNote] = useState('');
  const m = useMutation({ mutationFn: (decision: string) => api(path, { method: 'POST', body: { decision, note: note || undefined } }), onSuccess: () => { setNote(''); qc.invalidateQueries(); } });
  if (!isAdmin(me)) return null;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {allow.includes('APPROVE') && <Button size="sm" loading={m.isPending && m.variables === 'APPROVE'} onClick={() => m.mutate('APPROVE')}>Approve</Button>}
        <Input aria-label="Reviewer note" placeholder="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} className="h-8 w-48 text-xs" />
        {allow.includes('REJECT') && <Button size="sm" variant="danger" loading={m.isPending && m.variables === 'REJECT'} onClick={() => m.mutate('REJECT')}>Reject</Button>}
        {allow.includes('SUSPEND') && <Button size="sm" variant="secondary" onClick={() => m.mutate('SUSPEND')}>Suspend</Button>}
      </div>
      {m.error && <p className="text-xs text-danger">{(m.error as Error).message}</p>}
    </div>
  );
}

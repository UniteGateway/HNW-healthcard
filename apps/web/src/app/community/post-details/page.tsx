'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Flag, ThumbsUp, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, LoadingBlock, Modal, Notice, Select, Textarea } from '@hnw/ui';
import { REPORT_REASONS, REPORT_REASON_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago, fmtDateTime } from '@/lib/format';
import { CommPage, CureClaimNote, type PostView } from '@/components/community-ui';
import { CrisisHelp, useData } from '@/components/wellness-ui';

interface Detail extends PostView { reported: boolean; moderationNote: string | null; commentList: Array<{ id: string; body: string; createdAt: string; mine: boolean; author: string }> }

function Report({ code, onClose }: { code: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('MEDICAL_MISINFORMATION'); const [detail, setDetail] = useState('');
  const m = useMutation({ mutationFn: () => api<{ hidden: boolean }>(`/community/posts/${code}/report`, { method: 'POST', body: { reason, detail: detail || undefined } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['comm'] }) });
  return (
    <Modal open onClose={onClose} title="Report this post" footer={m.isSuccess ? <Button onClick={onClose}>Close</Button> : <><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" loading={m.isPending} onClick={() => m.mutate()}>Report</Button></>}>
      {m.isSuccess ? <p className="text-sm text-slate-700">Thank you. A moderator will review it{m.data.hidden ? '; the post is hidden until then' : ''}.</p> : (
        <div className="space-y-3">
          <Field label="What’s wrong?" htmlFor="r"><Select id="r" value={reason} onChange={(e) => setReason(e.target.value)}>{REPORT_REASONS.map((r) => <option key={r} value={r}>{REPORT_REASON_LABEL[r]}</option>)}</Select></Field>
          {reason === 'SELF_HARM' && <CrisisHelp title="If someone is in danger right now" />}
          <Field label="Details (optional)" htmlFor="d"><Textarea id="d" rows={3} maxLength={500} value={detail} onChange={(e) => setDetail(e.target.value)} /></Field>
          {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
        </div>
      )}
    </Modal>
  );
}

function Body() {
  const code = useSearchParams().get('code') ?? '';
  const router = useRouter(); const qc = useQueryClient();
  const q = useData<Detail>(`/community/posts/${code}`, 'comm', !!code);
  const [reply, setReply] = useState(''); const [anon, setAnon] = useState(false); const [report, setReport] = useState(false);
  const inv = () => qc.invalidateQueries({ queryKey: ['comm'] });
  const help = useMutation({ mutationFn: (on: boolean) => api(`/community/posts/${code}/helpful`, { method: 'POST', body: { on } }), onSuccess: inv });
  const add = useMutation({ mutationFn: () => api<{ crisis: boolean }>(`/community/posts/${code}/comments`, { method: 'POST', body: { body: reply, anonymous: anon } }), onSuccess: () => { setReply(''); inv(); } });
  const delC = useMutation({ mutationFn: (id: string) => api(`/community/comments/${id}`, { method: 'DELETE' }), onSuccess: inv });
  const del = useMutation({ mutationFn: () => api(`/community/posts/${code}`, { method: 'DELETE' }), onSuccess: () => { inv(); router.push('/community/discussion-feed'); } });
  if (!code) return <Notice tone="warning">No post selected. <Link href="/community/discussion-feed" className="underline">Browse discussions</Link></Notice>;
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data!;
  return (
    <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
      <div className="space-y-4">
        <Card><CardBody className="space-y-3">
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><Link href={`/community/discussion-feed?group=${p.group.slug}`}><Badge tone="info">{p.group.name}</Badge></Link><span>{p.author}{p.anonymous && ' (anonymous)'}</span><span>· {fmtDateTime(p.createdAt)}</span></p>
          {p.status !== 'VISIBLE' && <Notice tone="warning" title={p.status === 'HIDDEN' ? 'Hidden while a moderator reviews it' : 'Removed'}>{p.moderationNote ?? 'Only you can see this post.'}</Notice>}
          <h2 className="text-2xl font-semibold text-navy">{p.title}</h2>
          <p className="whitespace-pre-line text-slate-700">{p.body}</p>
          {p.cureClaim && <CureClaimNote />}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button size="sm" variant={p.reacted ? 'primary' : 'secondary'} onClick={() => help.mutate(!p.reacted)} aria-pressed={p.reacted} disabled={p.mine}><ThumbsUp className="h-4 w-4" /> Helpful · {p.helpful}</Button>
            {p.mine ? <Button size="sm" variant="ghost" onClick={() => del.mutate()} loading={del.isPending}><Trash2 className="h-4 w-4" /> Delete</Button>
              : <Button size="sm" variant="ghost" onClick={() => setReport(true)} disabled={p.reported}><Flag className="h-4 w-4" /> {p.reported ? 'Reported' : 'Report'}</Button>}
          </div>
        </CardBody></Card>
        <Card>
          <CardHeader title={`${p.commentList.length} repl${p.commentList.length === 1 ? 'y' : 'ies'}`} />
          <CardBody className="space-y-4">
            <ul className="space-y-3">
              {p.commentList.map((c) => (
                <li key={c.id} className="rounded-2xl bg-soft p-3">
                  <p className="flex items-center justify-between text-xs text-slate-500"><span className="font-medium text-slate-700">{c.author}</span><span className="flex items-center gap-2">{ago(c.createdAt)}{c.mine && <button aria-label="Delete reply" onClick={() => delC.mutate(c.id)} className="text-slate-400 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>}</span></p>
                  <p className="mt-1 text-sm text-slate-700">{c.body}</p>
                </li>
              ))}
            </ul>
            {p.status === 'VISIBLE' && (
              <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="space-y-2">
                <Field label="Your reply" htmlFor="rp"><Textarea id="rp" rows={3} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} required /></Field>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /> Reply anonymously</label>
                  <Button type="submit" variant="accent" size="sm" loading={add.isPending} disabled={reply.trim().length < 2}>Reply</Button>
                </div>
                {add.error && <Notice tone="warning">{(add.error as ApiError).message}</Notice>}
                {add.data?.crisis && <CrisisHelp />}
              </form>
            )}
          </CardBody>
        </Card>
      </div>
      <div className="space-y-4">
        <CrisisHelp />
        <Card><CardBody className="text-sm text-slate-600">Replies are from members sharing their experience. For medical questions, <Link href="/telemedicine" className="font-semibold text-orange-600 underline">talk to a doctor</Link>.</CardBody></Card>
      </div>
      {report && <Report code={code} onClose={() => setReport(false)} />}
    </div>
  );
}

export default function PostDetails() {
  return <CommPage title="Discussion"><Suspense fallback={<LoadingBlock rows={4} />}><Body /></Suspense></CommPage>;
}

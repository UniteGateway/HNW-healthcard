'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { COMMUNITY_LIMITS, screenPost } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { CommPage } from '@/components/community-ui';
import { CrisisHelp, useData } from '@/components/wellness-ui';

function Body() {
  const qc = useQueryClient();
  const groups = useData<Array<{ slug: string; name: string }>>('/community/groups', 'comm');
  const [f, setF] = useState({ groupSlug: useSearchParams().get('group') ?? '', title: '', body: '', anonymous: false, guidelines: false });
  const live = screenPost(`${f.title}\n${f.body}`);
  const m = useMutation({ mutationFn: () => api<{ code: string; crisis: boolean; cureClaim: boolean }>('/community/posts', { method: 'POST', body: f }), onSuccess: () => qc.invalidateQueries({ queryKey: ['comm'] }) });
  if (m.data) return (
    <Card><CardBody className="space-y-3">
      <p className="text-lg font-semibold text-emerald-700">Posted. Thanks for sharing.</p>
      {m.data.crisis && <CrisisHelp title="We noticed you may be going through a hard time" />}
      {m.data.cureClaim && <Notice tone="warning">Your post mentions a cure or stopping treatment, so it shows a reminder to readers and may be reviewed by a moderator.</Notice>}
      <Link href={`/community/post-details?code=${m.data.code}`} className="font-semibold text-orange-600 underline">View your post</Link>
    </CardBody></Card>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
      <Card>
        <CardHeader title="Start a discussion" />
        <CardBody>
          <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
            <Field label="Group" htmlFor="g" required><Select id="g" value={f.groupSlug} onChange={(e) => setF({ ...f, groupSlug: e.target.value })} required><option value="">Choose a group</option>{groups.data?.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}</Select></Field>
            <Field label="Title" htmlFor="t" required><Input id="t" maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required /></Field>
            <Field label="What would you like to share or ask?" htmlFor="b" required hint={`${f.body.length}/${COMMUNITY_LIMITS.maxBody}`}><Textarea id="b" rows={7} maxLength={COMMUNITY_LIMITS.maxBody} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required /></Field>
            {live.blocked.map((b) => <Notice key={b} tone="warning">{b}</Notice>)}
            {live.crisis && <CrisisHelp />}
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={f.anonymous} onChange={(e) => setF({ ...f, anonymous: e.target.checked })} /> Post anonymously (others see a nickname; moderators can still act on reports)</label>
            <label className="flex gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={f.guidelines} onChange={(e) => setF({ ...f, guidelines: e.target.checked })} /> I’ll follow the community guidelines: be kind, share experiences rather than prescriptions, and no contact details or selling.</label>
            {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
            <Button type="submit" variant="accent" loading={m.isPending} disabled={!f.guidelines || live.blocked.length > 0}>Post</Button>
          </form>
        </CardBody>
      </Card>
      <div className="space-y-4">
        <Card><CardHeader title="Good posts" /><CardBody><ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600"><li>Share what worked for you and why.</li><li>Ask clear questions.</li><li>Leave out names, phone numbers and addresses — yours and others’.</li><li>For symptoms or medicines, ask a doctor.</li></ul></CardBody></Card>
        <CrisisHelp />
      </div>
    </div>
  );
}

export default function CreatePost() {
  return <CommPage title="New post" description={`Up to ${COMMUNITY_LIMITS.postsPerDay} posts a day.`}><Suspense fallback={<LoadingBlock rows={4} />}><Body /></Suspense></CommPage>;
}

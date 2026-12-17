'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { EmptyState, ErrorState, Input, LoadingBlock, Select, buttonClass } from '@hnw/ui';
import { CommPage, PostCard, type PostView } from '@/components/community-ui';
import { useData } from '@/components/wellness-ui';

function Body() {
  const sp = useSearchParams(); const router = useRouter();
  const group = sp.get('group') ?? ''; const mine = sp.get('mine') ?? '';
  const [text, setText] = useState(sp.get('q') ?? '');
  const groups = useData<Array<{ slug: string; name: string }>>('/community/groups', 'comm');
  const qs = new URLSearchParams({ ...(group ? { group } : {}), ...(mine ? { mine } : {}), ...(sp.get('q') ? { q: sp.get('q')! } : {}) }).toString();
  const q = useData<PostView[]>(`/community/posts${qs ? `?${qs}` : ''}`, 'comm');
  const go = (k: string, v: string) => { const n = new URLSearchParams(sp.toString()); if (v) n.set(k, v); else n.delete(k); router.replace(`/community/discussion-feed?${n}`); };
  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); go('q', text.trim()); }} className="flex flex-wrap gap-2">
        <label className="relative min-w-[200px] flex-1"><span className="sr-only">Search discussions</span><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input className="pl-9" placeholder="Search discussions" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <label className="sr-only" htmlFor="g">Group</label>
        <Select id="g" value={group} onChange={(e) => go('group', e.target.value)} className="w-auto"><option value="">All groups</option>{groups.data?.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}</Select>
        <Select aria-label="Show" value={mine} onChange={(e) => go('mine', e.target.value)} className="w-auto"><option value="">Everything</option><option value="1">My groups</option></Select>
      </form>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length
        ? <EmptyState title="No discussions here yet" description="Start one — someone else is probably wondering the same thing." action={<Link href={`/community/create-post${group ? `?group=${group}` : ''}`} className={buttonClass({ variant: 'accent', size: 'sm' })}>Start a discussion</Link>} />
        : <div className="space-y-3">{q.data!.map((p) => <PostCard key={p.id} p={p} />)}</div>}
    </div>
  );
}

export default function DiscussionFeed() {
  return <CommPage title="Discussions" description="Questions, tips and encouragement from HNW members." actions={<Link href="/community/create-post" className={buttonClass({ variant: 'accent', size: 'sm' })}>New post</Link>}><Suspense fallback={<LoadingBlock rows={4} />}><Body /></Suspense></CommPage>;
}

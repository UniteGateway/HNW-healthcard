'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, ErrorState, LoadingBlock } from '@hnw/ui';
import { GROUP_TOPIC_LABEL, type GroupTopic } from '@hnw/validation';
import { api } from '@/lib/api';
import { CommPage } from '@/components/community-ui';
import { useData } from '@/components/wellness-ui';

interface Group { id: string; slug: string; name: string; topic: GroupTopic; description: string; rules: string[]; image: string | null; isDemo: boolean; members: number; posts: number; joined: boolean }

function Body() {
  const qc = useQueryClient();
  const q = useData<Group[]>('/community/groups', 'comm');
  const m = useMutation({ mutationFn: ({ slug, on }: { slug: string; on: boolean }) => api(`/community/groups/${slug}/membership`, { method: 'POST', body: { on } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['comm'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {q.data!.map((g) => (
        <Card key={g.id} className="overflow-hidden">
          <div className="relative h-32 bg-soft">{g.image && <Image src={g.image} alt="" fill sizes="(min-width:1024px) 33vw, 100vw" className="object-cover" />}</div>
          <CardBody className="space-y-2">
            <p className="flex items-center justify-between"><Badge tone="info">{GROUP_TOPIC_LABEL[g.topic]}</Badge>{g.joined && <Badge tone="success">Joined</Badge>}</p>
            <h2 className="font-semibold text-navy">{g.name}</h2>
            <p className="text-sm text-slate-600">{g.description}</p>
            <p className="text-xs text-slate-500">{g.members} members · {g.posts} posts</p>
            <div className="flex gap-2 pt-1">
              <Link href={`/community/discussion-feed?group=${g.slug}`} className="rounded-full bg-white px-3 py-1.5 text-sm font-medium text-navy ring-1 ring-navy-100 hover:bg-violet-50">Open</Link>
              <Button size="sm" variant={g.joined ? 'ghost' : 'primary'} loading={m.isPending && m.variables?.slug === g.slug} onClick={() => m.mutate({ slug: g.slug, on: !g.joined })}>{g.joined ? 'Leave' : 'Join'}</Button>
            </div>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

export default function Groups() {
  return (
    <CommPage title="Groups" description="Peer-support groups by topic. Members share experiences — not medical advice.">
      <Body />
      <Card><CardBody className="text-sm text-slate-600"><span className="font-semibold text-navy">Group rules: </span>Be kind. Share experiences, not prescriptions. No phone numbers, emails or selling. In an emergency call 112; for mental health support call Tele-MANAS 14416.</CardBody></Card>
    </CommPage>
  );
}

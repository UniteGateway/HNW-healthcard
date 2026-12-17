'use client';
import { useQuery } from '@tanstack/react-query';
import { Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { MemberPage } from '@/components/member-ui';
import { RecommendationList } from '@/components/recommendations';
import type { Recommendation } from '@/lib/member';

function Basis() {
  const q = useQuery({ queryKey: ['recommendations'], queryFn: () => api<{ items: Recommendation[]; basis: string }>('/member/recommendations') });
  return q.data ? <Notice tone="info">{q.data.basis}</Notice> : null;
}

export default function RecommendationsPage() {
  return <MemberPage title="For you" description="Reminders and next steps based on your own account.">{() => <div className="space-y-4"><Basis /><RecommendationList /></div>}</MemberPage>;
}

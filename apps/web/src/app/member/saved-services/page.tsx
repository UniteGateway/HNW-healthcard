'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, FlaskConical, Hospital, Stethoscope, Store, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { MemberPage } from '@/components/member-ui';

interface Saved { id: string; kind: 'HOSPITAL' | 'LAB' | 'DOCTOR' | 'RESOURCE'; refId: string; title: string; subtitle: string | null; href: string; createdAt: string }
const K = { HOSPITAL: { icon: Hospital, label: 'Hospital' }, LAB: { icon: FlaskConical, label: 'Lab' }, DOCTOR: { icon: Stethoscope, label: 'Doctor' }, RESOURCE: { icon: Store, label: 'Listing' } };

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['saved'], queryFn: () => api<Saved[]>('/me/saved') });
  const del = useMutation({ mutationFn: (s: Saved) => api(`/me/saved/${s.kind}/${s.refId}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['saved'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState icon={<Bookmark />} title="Nothing saved yet" description="Tap Save on a hospital, lab, doctor or listing to find it here quickly." action={<Link href="/member/partner-directory" className={buttonClass({ variant: 'accent' })}>Browse partners</Link>} />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {q.data!.map((s) => { const k = K[s.kind]; return (
        <Card key={s.id} className="flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-navy-50 text-navy"><k.icon className="h-5 w-5" /></span>
          <Link href={s.href} className="min-w-0 flex-1 hover:text-orange"><p className="truncate font-semibold text-navy">{s.title}</p><p className="text-xs text-slate-500"><Badge tone="neutral">{k.label}</Badge> {s.subtitle} · saved {fmtDate(s.createdAt)}</p></Link>
          <Button variant="ghost" size="sm" aria-label={`Remove ${s.title}`} onClick={() => del.mutate(s)}><Trash2 className="h-4 w-4" /></Button>
        </Card>
      ); })}
    </div>
  );
}

export default function SavedServicesPage() {
  return <MemberPage title="Saved" description="Hospitals, labs, doctors and listings you’ve bookmarked.">{() => <Inner />}</MemberPage>;
}

'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bed, Bookmark, BookmarkCheck, CalendarDays, FlaskConical, FolderLock, Hospital, LifeBuoy, QrCode, Search, Siren, Upload, Users, Video, type LucideIcon } from 'lucide-react';
import type React from 'react';
import { PageHeader, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth, useMe } from '@/lib/session';

export const ACTION_ICON: Record<string, LucideIcon> = { qr: QrCode, hospital: Hospital, video: Video, flask: FlaskConical, folder: FolderLock, upload: Upload, users: Users, calendar: CalendarDays, bed: Bed, help: LifeBuoy, siren: Siren, search: Search };

export function Toggle({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onChange}
      className={cn('relative h-7 w-12 shrink-0 rounded-full transition focus-visible:ring-4 focus-visible:ring-orange-200 disabled:cursor-not-allowed', on ? 'bg-emerald-500' : 'bg-slate-300', disabled && 'opacity-60')}>
      <span className={cn('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition', on ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

interface Saved { id: string; kind: string; refId: string }

/** Bookmark a hospital, lab, doctor or listing to the member's saved services. Hidden for guests. */
export function SaveButton({ kind, refId, className }: { kind: 'HOSPITAL' | 'LAB' | 'DOCTOR' | 'RESOURCE'; refId: string; className?: string }) {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['saved'], queryFn: () => api<Saved[]>('/me/saved'), enabled: !!me.data });
  const saved = !!q.data?.some((s) => s.kind === kind && s.refId === refId);
  const m = useMutation({
    mutationFn: () => (saved ? api(`/me/saved/${kind}/${refId}`, { method: 'DELETE' }) : api('/me/saved', { body: { kind, refId } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['saved'] }),
  });
  // Wait for the saved list, so a click never toggles from a not-yet-known state.
  if (!me.data || !q.data) return null;
  const Icon = saved ? BookmarkCheck : Bookmark;
  return (
    <button type="button" onClick={() => m.mutate()} disabled={m.isPending} aria-pressed={saved}
      className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition', saved ? 'bg-orange-50 text-orange-700 ring-orange-200' : 'bg-white text-navy ring-navy-100 hover:bg-soft', className)}>
      <Icon className="h-4 w-4" /> {saved ? 'Saved' : 'Save'}
    </button>
  );
}

export function QuickActionTile({ href, label, icon }: { href: string; label: string; icon: string }) {
  const Icon = ACTION_ICON[icon] ?? QrCode;
  return (
    <Link href={href} className="group flex flex-col items-center gap-2 rounded-2xl bg-white p-4 text-center shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-navy to-navy-700 text-white group-hover:from-orange group-hover:to-orange-600"><Icon className="h-5 w-5" /></span>
      <span className="text-sm font-semibold text-navy">{label}</span>
    </Link>
  );
}

/** Page frame for signed-in member pages inside the /member side navigation. */
export function MemberPage({ title, description, actions, children }: { title: string; description?: string; actions?: React.ReactNode; children: (me: import('@/lib/session').Me) => React.ReactNode }) {
  return (
    <div>
      <PageHeader title={title} description={description} actions={actions} />
      <RequireAuth>{children}</RequireAuth>
    </div>
  );
}

'use client';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, LoadingBlock, ErrorState, cn } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { fmtTime } from '@/lib/format';

export interface CalendarWindow {
  id: string;
  startsAt: string;
  endsAt: string;
  kind: 'OPEN' | 'BLOCKED';
  note: string | null;
  capacity: number;
  held: number;
  free: number;
}

const DAY = 86_400_000;
const istDayKey = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** 14-day availability grid. `source` is either the public endpoint or a provider-supplied list. */
export function AvailabilityCalendar({ resourceId, windows: given, onPick }: { resourceId?: string; windows?: CalendarWindow[]; onPick?: (w: CalendarWindow) => void }) {
  const [offset, setOffset] = useState(0);
  const from = useMemo(() => {
    const d = new Date(Date.now() + offset * 14 * DAY);
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }, [offset]);
  const to = new Date(from.getTime() + 14 * DAY);
  const q = useQuery({
    queryKey: ['calendar', resourceId, from.toISOString()],
    queryFn: () => api<CalendarWindow[]>(`/marketplace/resources/${resourceId}/availability${qs({ from: from.toISOString(), to: to.toISOString() })}`),
    enabled: !!resourceId && !given,
  });
  const windows = given ?? q.data ?? [];
  const days = Array.from({ length: 14 }, (_, i) => new Date(from.getTime() + i * DAY));
  if (!given && q.isLoading) return <LoadingBlock rows={2} label="Loading availability" />;
  if (!given && q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-slate-600">Times shown in IST. Free units are indicative until the provider approves.</p>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" disabled={offset <= 0} onClick={() => setOffset((o) => o - 1)} aria-label="Previous two weeks"><ChevronLeft className="h-4 w-4" /></Button>
          <Button size="sm" variant="ghost" disabled={offset >= 5} onClick={() => setOffset((o) => o + 1)} aria-label="Next two weeks"><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {days.map((d) => {
          const key = istDayKey(d);
          const ws = windows.filter((w) => istDayKey(new Date(w.startsAt)) <= key && istDayKey(new Date(new Date(w.endsAt).getTime() - 1)) >= key);
          return (
            <div key={key} className="min-h-[92px] rounded-xl bg-soft p-2 ring-1 ring-inset ring-navy-50">
              <p className="text-xs font-semibold text-navy">
                {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(d)}
              </p>
              <div className="mt-1 space-y-1">
                {ws.length === 0 && <p className="text-[11px] text-slate-400">Closed</p>}
                {ws.slice(0, 3).map((w) => {
                  const multiDay = new Date(w.endsAt).getTime() - new Date(w.startsAt).getTime() > DAY;
                  const label = multiDay ? 'All day' : `${fmtTime(w.startsAt)}–${fmtTime(w.endsAt)}`;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      disabled={!onPick || w.kind === 'BLOCKED' || w.free === 0}
                      onClick={() => onPick?.(w)}
                      className={cn(
                        'block w-full rounded-lg px-1.5 py-1 text-left text-[11px] leading-tight',
                        w.kind === 'BLOCKED' ? 'bg-slate-200 text-slate-500 line-through' : w.free === 0 ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800',
                        onPick && w.free > 0 && w.kind === 'OPEN' && 'hover:ring-1 hover:ring-emerald-400',
                      )}
                    >
                      {label}
                      <span className="block font-medium">{w.kind === 'BLOCKED' ? w.note ?? 'Blocked' : `${w.free}/${w.capacity} free`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

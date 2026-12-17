'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Card, LoadingBlock, Notice } from '@hnw/ui';
import { NOTIFICATION_CATEGORIES, NOTIFICATION_CHANNELS } from '@hnw/validation';
import { api } from '@/lib/api';

import { Toggle } from '@/components/member-ui';
import type { Prefs } from '@/lib/member';

const CH = { inApp: 'In app', email: 'Email', sms: 'SMS' } as const;

export function NotificationMatrix() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['prefs'], queryFn: () => api<Prefs>('/me/preferences') });
  const m = useMutation({
    mutationFn: (b: { category: string; channel: string; enabled: boolean }) => api<Prefs>('/me/preferences/notifications', { method: 'PATCH', body: b }),
    onSuccess: (d) => qc.setQueryData(['prefs'], d),
  });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  const p = q.data!;
  return (
    <div className="space-y-4">
      <Notice tone="info">Email and SMS are in test mode, so nothing is sent yet. Your choices are saved and will apply once they go live.</Notice>
      {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <caption className="sr-only">Notification choices by type and channel</caption>
          <thead className="bg-soft text-left text-xs uppercase tracking-wide text-slate-500"><tr><th scope="col" className="p-4">What</th>{NOTIFICATION_CHANNELS.map((c) => <th key={c} scope="col" className="p-4 text-center">{CH[c]}</th>)}</tr></thead>
          <tbody>
            {NOTIFICATION_CATEGORIES.map((c) => (
              <tr key={c.code} className="border-t border-navy-50">
                <th scope="row" className="p-4 text-left font-normal">
                  <p className="font-semibold text-navy">{c.title} {c.required && <Badge tone="neutral">Always in app</Badge>}</p>
                  <p className="text-xs text-slate-500">{c.description}</p>
                  {c.code === 'OFFERS' && <p className="mt-1 text-xs text-slate-500">Turning this on records your marketing consent; turning it off withdraws it.</p>}
                </th>
                {NOTIFICATION_CHANNELS.map((ch) => (
                  <td key={ch} className="p-4 text-center">
                    <Toggle label={`${c.title} by ${CH[ch]}`} on={p.notifications[c.code][ch]} disabled={(c.required && ch === 'inApp') || m.isPending}
                      onChange={() => m.mutate({ category: c.code, channel: ch, enabled: !p.notifications[c.code][ch] })} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}


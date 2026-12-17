'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, LoadingBlock, Notice, cn } from '@hnw/ui';
import { DEFAULT_ACCESSIBILITY, TEXT_SIZES, type AccessibilityPrefs } from '@hnw/validation';
import { api } from '@/lib/api';
import { applyA11y } from '@/components/a11y-provider';
import { MemberPage, Toggle } from '@/components/member-ui';
import type { Prefs } from '@/lib/member';

const SIZE_LABEL = { standard: 'Standard', large: 'Large', 'extra-large': 'Extra large' } as const;

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['prefs'], queryFn: () => api<Prefs>('/me/preferences') });
  const [a, setA] = useState<AccessibilityPrefs>(DEFAULT_ACCESSIBILITY);
  useEffect(() => { if (q.data) setA(q.data.accessibility); }, [q.data]);
  const m = useMutation({ mutationFn: () => api<Prefs>('/me/preferences/accessibility', { method: 'PATCH', body: a }), onSuccess: (d) => { qc.setQueryData(['prefs'], d); applyA11y(d.accessibility); } });
  const update = (n: AccessibilityPrefs) => { setA(n); applyA11y(n); };
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const rows: Array<{ k: 'highContrast' | 'reduceMotion' | 'underlineLinks'; title: string; hint: string }> = [
    { k: 'highContrast', title: 'High contrast', hint: 'Darker text and stronger borders.' },
    { k: 'reduceMotion', title: 'Reduce motion', hint: 'Turns off animations and smooth scrolling.' },
    { k: 'underlineLinks', title: 'Underline links', hint: 'Makes links easy to spot without colour.' },
  ];
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Text size" />
        <CardBody>
          <div role="radiogroup" aria-label="Text size" className="grid gap-3 sm:grid-cols-3">
            {TEXT_SIZES.map((s, i) => (
              <button key={s} type="button" role="radio" aria-checked={a.textSize === s} onClick={() => update({ ...a, textSize: s })}
                className={cn('rounded-2xl border p-4 text-left transition', a.textSize === s ? 'border-orange bg-orange-50' : 'border-navy-100 hover:border-navy-200')}>
                <span className="block font-semibold text-navy" style={{ fontSize: `${16 + i * 3}px` }}>Aa</span>
                <span className="text-sm text-slate-600">{SIZE_LABEL[s]}</span>
              </button>
            ))}
          </div>
        </CardBody>
      </Card>
      <Card className="divide-y divide-navy-50">
        {rows.map((r) => (
          <div key={r.k} className="flex items-center justify-between gap-4 p-4">
            <div><p className="font-medium text-navy">{r.title}</p><p className="text-sm text-slate-500">{r.hint}</p></div>
            <Toggle label={r.title} on={a[r.k]} onChange={() => update({ ...a, [r.k]: !a[r.k] })} />
          </div>
        ))}
      </Card>
      <Notice tone="info">Changes preview straight away on this device. Save to keep them on every device you sign in on. Your browser and phone settings (zoom, dark mode, screen reader) still work as usual.</Notice>
      {m.isSuccess && <Notice tone="success">Saved.</Notice>}
      <div className="flex gap-2">
        <Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save</Button>
        <Button variant="ghost" onClick={() => update(DEFAULT_ACCESSIBILITY)}>Reset to default</Button>
      </div>
    </div>
  );
}

export default function AccessibilityPage() {
  return <MemberPage title="Accessibility" description="Make HNW easier to read and use.">{() => <Inner />}</MemberPage>;
}

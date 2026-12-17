'use client';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GROWTH_SOURCE_LABEL, ageLabel } from '@hnw/validation';
import { fmtDate } from '@/lib/format';
import type { Growth } from '@/lib/bsquare';

/** One measurement against the child's age. Only the child's own entries — no reference curves are drawn or computed. */
export function GrowthChart({ entries, field, unit, name }: { entries: Growth[]; field: 'heightCm' | 'weightKg'; unit: string; name: string }) {
  const data = entries.filter((e) => e[field] != null).map((e) => ({ age: Math.round((e.ageMonths / 12) * 100) / 100, value: e[field] as number, date: e.measuredOn, source: e.source, months: e.ageMonths }));
  if (data.length < 1) return <p className="grid h-48 place-items-center rounded-2xl bg-soft text-sm text-slate-500">No {name.toLowerCase()} entries yet.</p>;
  const vals = data.map((d) => d.value);
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = Math.max(1, (max - min) * 0.25);
  return (
    <div className="h-56" role="img" aria-label={`${name} by age. ${data.length} entries; latest ${data.at(-1)!.value} ${unit} at ${ageLabel(data.at(-1)!.months)}.`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis type="number" dataKey="age" domain={['dataMin - 0.2', 'dataMax + 0.2']} tickFormatter={(v: number) => `${Math.floor(v)}y`} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <YAxis domain={[Math.floor(min - pad), Math.ceil(max + pad)]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={36} />
          <Tooltip
            cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }}
            content={({ active, payload }) => {
              const p = active && payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!p) return null;
              return <div className="rounded-xl bg-white px-3 py-2 text-xs shadow-lift ring-1 ring-navy-100"><p className="font-semibold text-navy">{p.value} {unit}</p><p className="text-slate-500">{fmtDate(p.date)} · age {ageLabel(p.months)}</p><p className="text-slate-500">{GROWTH_SOURCE_LABEL[p.source]}</p></div>;
            }}
          />
          <Line isAnimationActive={false} type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2} dot={{ r: 4.5, fill: '#2563eb', stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 6 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

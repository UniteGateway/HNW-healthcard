'use client';
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtDate } from '@/lib/format';

/** One parameter over time, with its reference range shaded. */
export function TrendChart({ points, low, high, unit, name }: { points: Array<{ at: string; numeric: number }>; low: number | null; high: number | null; unit: string | null; name: string }) {
  const data = points.map((p) => ({ date: fmtDate(p.at), value: p.numeric }));
  const vals = data.map((d) => d.value).concat([low ?? NaN, high ?? NaN].filter(Number.isFinite));
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const pad = (max - min || Math.abs(max) || 1) * 0.2;
  return (
    <div className="h-56" role="img" aria-label={`${name} over time`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          {(low !== null || high !== null) && <ReferenceArea y1={low ?? min - pad} y2={high ?? max + pad} fill="#10b981" fillOpacity={0.08} />}
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
          <YAxis domain={[Math.floor(min - pad), Math.ceil(max + pad)]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={48} />
          <Tooltip formatter={(v: number) => [`${v}${unit ? ` ${unit}` : ''}`, name]} />
          <Line isAnimationActive={false} type="monotone" dataKey="value" stroke="#F07828" strokeWidth={2.5} dot={{ r: 4, fill: '#102A46', stroke: '#102A46' }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

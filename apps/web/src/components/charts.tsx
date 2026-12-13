'use client';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINR } from '@hnw/validation';

const NAVY = '#102A46';
const axis = { fontSize: 11, fill: '#64748b' };

/** Single-series monthly revenue bars (one series → no legend). */
export function RevenueChart({ data }: { data: Array<{ month: string; revenuePaise: number }> }) {
  if (!data.length) return <p className="py-8 text-center text-sm text-slate-500">No completed engagements in the last 12 months.</p>;
  return (
    <div className="h-64" role="img" aria-label="Revenue by month">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <defs>
            <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#F07828" /><stop offset="100%" stopColor="#F3873F" stopOpacity={0.55} /></linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
          <YAxis tick={axis} axisLine={false} tickLine={false} width={72} tickFormatter={(v: number) => formatINR(v).replace('.00', '')} />
          <Tooltip cursor={{ fill: '#f6f8fb' }} formatter={(v: number) => [formatINR(v), 'Revenue']} />
          <Bar isAnimationActive={false} dataKey="revenuePaise" fill="url(#revFill)" radius={[6, 6, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal utilisation bars, 0–100%. */
export function UtilizationChart({ data }: { data: Array<{ title: string; utilizationPct: number }> }) {
  if (!data.length) return <p className="py-8 text-center text-sm text-slate-500">No availability published in this period.</p>;
  const rows = [...data].sort((a, b) => b.utilizationPct - a.utilizationPct).slice(0, 12);
  return (
    <div style={{ height: Math.max(160, rows.length * 34) }} role="img" aria-label="Utilisation by listing">
      <ResponsiveContainer>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke="#eef2f7" />
          <XAxis type="number" domain={[0, 100]} tick={axis} axisLine={false} tickLine={false} unit="%" />
          <YAxis type="category" dataKey="title" tick={axis} axisLine={false} tickLine={false} width={180} />
          <Tooltip cursor={{ fill: '#f6f8fb' }} formatter={(v: number) => [`${v}%`, 'Booked of open hours']} />
          <Bar isAnimationActive={false} dataKey="utilizationPct" fill={NAVY} radius={[0, 4, 4, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Member spending by month (single series). */
export function SpendChart({ data }: { data: Array<{ month: string; paise: number }> }) {
  if (!data.some((d) => d.paise > 0)) return <p className="py-8 text-center text-sm text-slate-500">No payments in the last 12 months.</p>;
  const rows = data.map((d) => ({ ...d, label: new Date(`${d.month}-01T00:00:00Z`).toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }) }));
  return (
    <div className="h-56" role="img" aria-label="Spending by month over the last 12 months">
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis tick={axis} axisLine={false} tickLine={false} width={72} tickFormatter={(v: number) => formatINR(v).replace('.00', '')} />
          <Tooltip cursor={{ fill: '#f6f8fb' }} formatter={(v: number) => [formatINR(v), 'Spent']} />
          <Bar isAnimationActive={false} dataKey="paise" fill={NAVY} radius={[6, 6, 0, 0]} maxBarSize={32} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

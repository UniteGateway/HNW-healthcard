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

/* Categorical slots (validated: light surface, adjacent CVD ΔE ≥ 11.8). Contrast < 3:1 for slots 2–4,
   so every multi-series chart below ships with a legend and a table view. */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600'] as const;

type Series = { key: string; label: string };

function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {series.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[i] }} />{s.label}</li>
      ))}
    </ul>
  );
}

function TableView({ rows, series, xKey, format }: { rows: Array<Record<string, string | number>>; series: Series[]; xKey: string; format: (v: number) => string }) {
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer text-slate-500 hover:text-slate-700">Show as table</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left">
          <thead><tr className="text-slate-500"><th className="py-1 pr-3 font-medium">Month</th>{series.map((s) => <th key={s.key} className="py-1 pr-3 text-right font-medium">{s.label}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={String(r[xKey])} className="border-t border-slate-100"><td className="py-1 pr-3">{r[xKey]}</td>{series.map((s) => <td key={s.key} className="py-1 pr-3 text-right tabular-nums">{format(Number(r[s.key]))}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

/** Stacked monthly bars for up to four categories, with a legend, hover tooltip and table view. */
export function StackedMonthlyChart({ data, series, format, label }: { data: Array<Record<string, string | number>>; series: Series[]; format: (v: number) => string; label: string }) {
  const total = data.reduce((t, r) => t + series.reduce((s, x) => s + Number(r[x.key] || 0), 0), 0);
  if (!data.length || total === 0) return <p className="py-8 text-center text-sm text-slate-500">Nothing recorded in the last 12 months.</p>;
  return (
    <div>
      <Legend series={series} />
      <div className="h-64" role="img" aria-label={label}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#eef2f7" />
            <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
            <YAxis tick={axis} axisLine={false} tickLine={false} width={72} tickFormatter={(v: number) => format(v).replace('.00', '')} allowDecimals={false} />
            <Tooltip cursor={{ fill: '#f6f8fb' }} formatter={(v: number, name: string) => [format(v), series.find((s) => s.key === name)?.label ?? name]} />
            {series.map((s, i) => (
              <Bar key={s.key} isAnimationActive={false} dataKey={s.key} stackId="a" fill={SERIES[i]} stroke="#ffffff" strokeWidth={2} maxBarSize={36} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <TableView rows={data} series={series} xKey="month" format={format} />
    </div>
  );
}

/** Single-series count bars (no legend). */
export function CountChart({ data, dataKey, label }: { data: Array<Record<string, string | number>>; dataKey: string; label: string }) {
  return (
    <div className="h-48" role="img" aria-label={label}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
          <YAxis tick={axis} axisLine={false} tickLine={false} width={36} allowDecimals={false} />
          <Tooltip cursor={{ fill: '#f6f8fb' }} formatter={(v: number) => [v, label]} />
          <Bar isAnimationActive={false} dataKey={dataKey} fill={NAVY} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

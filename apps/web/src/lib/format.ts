import { formatINR } from '@hnw/validation';
export { formatINR };

const TZ = 'Asia/Kolkata';
export const fmtDateTime = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(d)) : '—';
export const fmtDate = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d)) : '—';
export const fmtTime = (d: string | Date) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(d));
export const ago = (d: string | Date | null | undefined) => {
  if (!d) return 'never';
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
};
const ACRONYMS = new Set(['ICU', 'HDU', 'NICU', 'PICU', 'OT', 'B2B', 'B2C', 'GST', 'AERB', 'NABH', 'NABL', 'NOC']);
export const humanize = (s: string | null | undefined) =>
  s ? s.split('_').map((w, i) => (ACRONYMS.has(w) ? w : i === 0 ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase())).join(' ') : '';

/** <input type="datetime-local"> value in IST for a Date, and back. */
export const toLocalInput = (d: Date) => {
  const ist = new Date(d.getTime() + 330 * 60_000);
  return ist.toISOString().slice(0, 16);
};
export const fromLocalInput = (v: string) => new Date(`${v}:00+05:30`);

/** First name for greetings, skipping titles (Dr, Mr, Ms, Mrs, Shri, Smt) and the "(Sample)" marker. */
export const firstName = (name: string | null | undefined) => {
  const parts = (name ?? '').replace(/\s*\(.*?\)/g, '').trim().split(/\s+/);
  return (parts[0] && /^(dr|mr|mrs|ms|miss|shri|smt|prof)\.?$/i.test(parts[0]) ? parts[1] : parts[0]) ?? '';
};

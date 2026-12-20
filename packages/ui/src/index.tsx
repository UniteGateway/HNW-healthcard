import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

/* ---------- Button ---------- */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
const variants: Record<Variant, string> = {
  primary: 'bg-navy text-white hover:bg-navy-600 focus-visible:ring-navy-300',
  accent: 'bg-orange text-white hover:bg-orange-600 focus-visible:ring-orange-300',
  secondary: 'bg-black/[0.05] text-navy hover:bg-black/[0.08] focus-visible:ring-navy-200',
  ghost: 'text-navy hover:bg-black/[0.05] focus-visible:ring-navy-200',
  danger: 'bg-danger text-white hover:opacity-90 focus-visible:ring-red-300',
};
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}
/** Button styling for non-button elements (e.g. links), so links are never nested inside buttons. */
export function buttonClass({ variant = 'primary', size = 'md', className }: { variant?: Variant; size?: 'sm' | 'md' | 'lg'; className?: string } = {}) {
  return cn(
    'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold tracking-[-0.01em] transition duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
    size === 'sm' ? 'h-9 px-3.5 text-sm sm:h-8' : size === 'lg' ? 'h-12 px-6 text-[15px]' : 'h-11 px-5 text-[15px] sm:h-10 sm:text-sm',
    variants[variant],
    className,
  );
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, className })}
      {...rest}
    >
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}
      {children}
    </button>
  );
});

/* ---------- Card ---------- */
export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-[22px] bg-white shadow-card ring-1 ring-black/[0.04]', className)} {...rest} />;
}
export function CardHeader({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 px-5 pb-1 pt-5 sm:px-6', className)}>
      <div className="min-w-0">
        <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-navy">{title}</h3>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 py-4 sm:px-6', className)} {...rest} />;
}

/* ---------- Badge ---------- */
type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'gold' | 'orange';
const tones: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  danger: 'bg-red-50 text-red-700 ring-red-200',
  info: 'bg-navy-50 text-navy-600 ring-navy-100',
  gold: 'bg-gold-50 text-gold-700 ring-gold-100',
  orange: 'bg-orange-50 text-orange-700 ring-orange-100',
};
export function Badge({ tone = 'neutral', className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ring-transparent', tones[tone], className)} {...rest} />;
}

/* ---------- Form controls ---------- */
const control =
  'block min-h-[44px] w-full rounded-xl border-0 bg-white px-3.5 py-2.5 text-base text-ink ring-1 ring-inset ring-black/10 transition placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-slate-50 aria-[invalid=true]:ring-danger sm:text-sm';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(control, className)} {...rest} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...rest }, ref) {
  return <select ref={ref} className={cn(control, 'pr-8', className)} {...rest} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(control, 'min-h-[88px]', className)} {...rest} />;
});
export function Field({ label, htmlFor, hint, error, children, className, required }: { label: ReactNode; htmlFor?: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-navy">
        {label}
        {required && <span className="ml-0.5 text-orange" aria-hidden>*</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

/* ---------- States ---------- */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-navy-50', className)} aria-hidden />;
}
export function LoadingBlock({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div className="space-y-3" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}
export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[22px] bg-white px-6 py-12 text-center ring-1 ring-black/[0.04]">
      {icon && <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-soft text-navy-300 [&_svg]:h-7 [&_svg]:w-7">{icon}</div>}
      <p className="text-[17px] font-semibold text-navy">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <div role="alert" className="rounded-2xl bg-red-50 px-5 py-4 text-sm text-red-800 ring-1 ring-inset ring-red-200">
      <p className="font-medium">We couldn’t load this.</p>
      <p className="mt-1">{msg}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-3 font-medium underline underline-offset-2">
          Try again
        </button>
      )}
    </div>
  );
}

/* ---------- Layout helpers ---------- */
export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="text-[13px] font-semibold text-orange-600">{eyebrow}</p>}
        <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-navy sm:text-[36px]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
const STAT_ACCENT = {
  navy: { chip: 'bg-navy-50 text-navy', bar: 'bg-navy' },
  orange: { chip: 'bg-orange-50 text-orange-600', bar: 'bg-orange' },
  gold: { chip: 'bg-amber-50 text-amber-700', bar: 'bg-gold' },
  green: { chip: 'bg-emerald-50 text-emerald-700', bar: 'bg-emerald-500' },
  red: { chip: 'bg-red-50 text-red-700', bar: 'bg-red-500' },
} as const;
export type StatAccent = keyof typeof STAT_ACCENT;
/** KPI tile. `icon` renders in a tinted chip; `tone="alert"` switches the accent to orange and adds a marker bar. */
export function Stat({ label, value, hint, tone, icon, accent = 'navy', className }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'alert'; icon?: ReactNode; accent?: StatAccent; className?: string }) {
  const a = STAT_ACCENT[tone === 'alert' ? 'orange' : accent];
  return (
    <Card className={cn('relative h-full overflow-hidden p-5 transition hover:-translate-y-0.5 hover:shadow-lift', className)}>
      {tone === 'alert' && <div aria-hidden className={cn('absolute inset-y-0 left-0 w-1', a.bar)} />}
      <div className="relative flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium leading-snug text-slate-500">{label}</p>
        {icon && <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl [&_svg]:h-5 [&_svg]:w-5', a.chip)} aria-hidden>{icon}</span>}
      </div>
      <p className="relative mt-2 text-[1.75rem] font-semibold leading-none tracking-[-0.02em] text-navy">{value}</p>
      {hint && <p className="relative mt-2 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}
export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto rounded-2xl bg-white ring-1 ring-black/[0.04]', className)}>
      <table className="min-w-full divide-y divide-black/[0.06] text-sm">
        <thead className="bg-soft/70">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="whitespace-nowrap px-4 py-3 text-left text-[13px] font-medium text-slate-500">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-black/[0.05]">{children}</tbody>
      </table>
    </div>
  );
}
export function Td({ className, ...rest }: HTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('px-4 py-3 align-top text-slate-700', className)} {...rest} />;
}

export function Notice({ tone = 'info', title, children, className }: { tone?: 'info' | 'warning' | 'danger' | 'success'; title?: ReactNode; children: ReactNode; className?: string }) {
  const t = {
    info: 'bg-navy-50 text-navy-700 ring-navy-100',
    warning: 'bg-amber-50 text-amber-900 ring-amber-200',
    danger: 'bg-red-50 text-red-900 ring-red-200',
    success: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
  }[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'note'} className={cn('rounded-2xl px-4 py-3 text-sm ring-1 ring-inset', t, className)}>
      {title && <p className="font-semibold">{title}</p>}
      <div className={title ? 'mt-0.5' : ''}>{children}</div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<{ value: T; label: ReactNode; count?: number }> }) {
  return (
    <div role="tablist" className="scrollbar-none flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-black/[0.05] p-1">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn('shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition', value === it.value ? 'bg-white text-navy shadow-[0_1px_3px_rgba(0,0,0,0.12)]' : 'text-slate-600 hover:text-navy')}
        >
          {it.label}
          {it.count !== undefined && <span className="ml-1.5 text-xs text-slate-400">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-[28px] bg-white shadow-lift sm:rounded-[28px]" onClick={(e) => e.stopPropagation()}>
        <div aria-hidden className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-black/15 sm:hidden" />
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3 sm:pt-5">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-navy">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-black/[0.05] text-slate-500 hover:bg-black/10 hover:text-navy">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-3">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">{footer}</div>}
      </div>
    </div>
  );
}

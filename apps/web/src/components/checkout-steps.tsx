/** Progress indicator for the membership purchase flow. */
export function Steps({ step }: { step: 1 | 2 | 3 | 4 }) {
  const items = ['Choose plan', 'Checkout', 'Payment', 'Activate card'];
  return (
    <ol className="mb-8 flex flex-wrap items-center gap-2 text-xs font-semibold" aria-label="Progress">
      {items.map((s, i) => (
        <li key={s} className="flex items-center gap-2" aria-current={i + 1 === step ? 'step' : undefined}>
          <span className={`grid h-6 w-6 place-items-center rounded-full ${i + 1 < step ? 'bg-emerald-500 text-white' : i + 1 === step ? 'bg-orange text-white' : 'bg-navy-50 text-slate-500'}`}>{i + 1}</span>
          <span className={i + 1 === step ? 'text-navy' : 'text-slate-500'}>{s}</span>
          {i < items.length - 1 && <span className="mx-1 h-px w-6 bg-navy-100" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

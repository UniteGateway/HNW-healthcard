import Link from 'next/link';

/**
 * Text wordmark placeholder. No approved HNW logo asset exists in the repository yet —
 * replace this component with the approved logo file when it is supplied (do not invent a mark).
 */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <Link href="/" className={`inline-flex items-baseline gap-1.5 ${className}`} aria-label="HNW — Health & Wealth home">
      <span className="text-xl font-bold tracking-tight text-navy">HNW</span>
      <span className="hidden text-xs font-medium text-gold-700 sm:inline">Health &amp; Wealth</span>
    </Link>
  );
}

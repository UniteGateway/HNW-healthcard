import Link from 'next/link';

/**
 * HNW logo, redrawn as SVG from the brand reference supplied by the HNW team
 * (italic "HNW" with registered mark, orange swoosh, "Health & Wealth").
 * Replace with the master vector file when it is provided.
 */
export function Logo({ tone = 'dark', className = '' }: { tone?: 'dark' | 'light'; className?: string }) {
  const ink = tone === 'dark' ? '#102A46' : '#FFFFFF';
  return (
    <svg viewBox="0 0 230 64" className={className} role="img" aria-label="HNW — Health & Wealth">
      <text x="2" y="38" fontFamily="'Plus Jakarta Sans Variable', Inter, sans-serif" fontSize="44" fontWeight="800" fontStyle="italic" letterSpacing="-1.5" fill={ink}>HNW</text>
      <text x="112" y="14" fontFamily="Inter, sans-serif" fontSize="11" fontWeight="700" fill={ink}>®</text>
      <path d="M3 50 C 38 58, 84 54, 120 38 C 86 49, 44 52, 3 50 Z" fill="#F07828" />
      <text x="58" y="60" fontFamily="'Plus Jakarta Sans Variable', Inter, sans-serif" fontSize="15" fontWeight="700" fontStyle="italic" fill={ink}>Health &amp; Wealth</text>
    </svg>
  );
}

export function Wordmark({ className = '', tone = 'dark' }: { className?: string; tone?: 'dark' | 'light' }) {
  return (
    <Link href="/" className={`inline-flex shrink-0 items-center ${className}`} aria-label="HNW — Health & Wealth home">
      <Logo tone={tone} className="h-11 w-auto" />
    </Link>
  );
}

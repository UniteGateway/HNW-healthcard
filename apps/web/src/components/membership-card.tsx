import { Crown } from 'lucide-react';
import { cn } from '@hnw/ui';

export type Tier = 'OXYGEN' | 'SILVER' | 'GOLD' | 'PLATINUM' | 'ELITE';

const STYLE: Record<Tier, { bg: string; text: string; label: string }> = {
  OXYGEN: { bg: 'linear-gradient(135deg,#9FB3C8 0%,#6B819A 55%,#4E6178 100%)', text: 'text-white', label: 'Oxygen' },
  SILVER: { bg: 'linear-gradient(135deg,#F1F3F5 0%,#BCC3CB 45%,#8C949D 100%)', text: 'text-navy-800', label: 'Silver' },
  GOLD: { bg: 'linear-gradient(135deg,#F7DE9C 0%,#D5B06B 45%,#A3782E 100%)', text: 'text-navy-900', label: 'Gold' },
  PLATINUM: { bg: 'linear-gradient(135deg,#24496F 0%,#102A46 50%,#071424 100%)', text: 'text-white', label: 'Platinum' },
  ELITE: { bg: 'linear-gradient(135deg,#2B2B2E 0%,#121214 60%,#000000 100%)', text: 'text-gold-300', label: 'Elite' },
};

/** Illustrative HNW membership card (CSS only, no imagery). */
export function MembershipCard({ tier, className, holder = 'HNW Membership Card', compact, number, validThru }: { tier: Tier; className?: string; holder?: string; compact?: boolean; number?: string; validThru?: string }) {
  const s = STYLE[tier];
  return (
    <div
      className={cn('relative aspect-[1.586] overflow-hidden rounded-2xl shadow-[0_20px_50px_-12px_rgba(7,20,36,0.55)] ring-1 ring-white/20', s.text, className)}
      style={{ background: s.bg }}
      aria-label={`${s.label} membership card`}
      role="img"
    >
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 320 200" preserveAspectRatio="none" aria-hidden>
        <path d="M120 200 C 190 150, 250 110, 320 40 L 320 70 C 260 125, 200 165, 150 200 Z" fill="url(#g)" opacity="0.9" />
        <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stopColor="#F07828" stopOpacity="0" /><stop offset="0.6" stopColor="#F3A24F" /><stop offset="1" stopColor="#D5B06B" /></linearGradient></defs>
      </svg>
      <div className={cn('relative flex h-full flex-col justify-between', compact ? 'p-3' : 'p-5')}>
        <div className="flex items-start justify-between">
          <div className="leading-none">
            <p className={cn('font-extrabold italic tracking-tight', compact ? 'text-base' : 'text-2xl')}>HNW<sup className="text-[0.4em]">®</sup></p>
            {!compact && <p className="mt-0.5 text-[10px] font-semibold italic opacity-90">Health &amp; Wealth</p>}
          </div>
          {tier === 'ELITE' && <Crown className={cn('text-gold', compact ? 'h-4 w-4' : 'h-6 w-6')} aria-hidden />}
        </div>
        {!compact && (
          <div className="flex items-center gap-2">
            <span className="h-7 w-10 rounded-md bg-gradient-to-br from-[#F4E3B5] to-[#C9A35A] ring-1 ring-black/10" aria-hidden />
            <span className="text-xs opacity-80" aria-hidden>)))</span>
            {number && <span className="ml-auto font-mono text-[13px] tracking-[0.12em] opacity-95">{number.replace(/(\d{4})(?=\d)/g, '$1 ')}</span>}
          </div>
        )}
        <div className="flex items-end justify-between">
          {!compact && <div className="text-[11px] font-medium opacity-90"><p>{holder}</p>{validThru && <p className="mt-0.5 text-[10px] opacity-80">Valid thru {validThru}</p>}</div>}
          <p className={cn('text-right font-semibold italic leading-tight', compact ? 'text-xs' : 'text-lg')}>{s.label}{!compact && <span className="block text-[0.7em] font-medium not-italic opacity-90">Member</span>}</p>
        </div>
      </div>
    </div>
  );
}

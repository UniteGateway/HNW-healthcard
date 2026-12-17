import { PlannedScreen } from '@/components/planned-screen';
import { TierDetail } from './tier-detail';

const TIERS: Record<string, 'OXYGEN' | 'SILVER' | 'GOLD' | 'PLATINUM' | 'ELITE'> = { oxygen: 'OXYGEN', silver: 'SILVER', gold: 'GOLD', platinum: 'PLATINUM', 'elite-preview': 'ELITE' };

/** /membership/{oxygen|silver|gold|platinum|elite-preview}; any other unbuilt membership screen shows its roadmap page. */
export default async function TierPage({ params }: { params: Promise<{ tier: string }> }) {
  const { tier } = await params;
  const t = TIERS[tier];
  if (!t) return <PlannedScreen route={`/membership/${tier}`} />;
  return <TierDetail tier={t} />;
}

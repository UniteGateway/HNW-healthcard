export interface CancellationTier {
  /** Tier applies when the cancellation happens at least this many hours before the start. */
  minHoursBefore: number;
  /** Share of the amount paid that is refunded, in bps. */
  refundBps: number;
}

export interface CancellationPolicy {
  name: string;
  tiers: CancellationTier[];
  /** Short human readable summary shown at booking time and in the agreement. */
  summary?: string;
}

export const DEFAULT_CANCELLATION_POLICIES: Record<'FLEXIBLE' | 'MODERATE' | 'STRICT', CancellationPolicy> = {
  FLEXIBLE: {
    name: 'Flexible',
    tiers: [
      { minHoursBefore: 24, refundBps: 10_000 },
      { minHoursBefore: 4, refundBps: 5_000 },
      { minHoursBefore: 0, refundBps: 0 },
    ],
  },
  MODERATE: {
    name: 'Moderate',
    tiers: [
      { minHoursBefore: 72, refundBps: 10_000 },
      { minHoursBefore: 24, refundBps: 5_000 },
      { minHoursBefore: 0, refundBps: 0 },
    ],
  },
  STRICT: {
    name: 'Strict',
    tiers: [
      { minHoursBefore: 168, refundBps: 10_000 },
      { minHoursBefore: 72, refundBps: 5_000 },
      { minHoursBefore: 0, refundBps: 0 },
    ],
  },
};

export function validatePolicy(policy: CancellationPolicy): void {
  if (!policy.tiers.length) throw new Error('Policy needs at least one tier');
  for (const t of policy.tiers) {
    if (t.minHoursBefore < 0 || t.refundBps < 0 || t.refundBps > 10_000) throw new Error('Invalid tier');
  }
}

export type CancelledBy = 'REQUESTER' | 'PROVIDER' | 'PLATFORM';

export interface RefundComputation {
  refundBps: number;
  refundPaise: number;
  retainedPaise: number;
  hoursBeforeStart: number;
  reason: string;
}

/**
 * Refund owed on cancellation. Provider- or platform-initiated cancellations are always refunded in full;
 * requester cancellations follow the tier table captured in the signed agreement.
 */
export function computeCancellationRefund(args: {
  policy: CancellationPolicy;
  paidPaise: number;
  startsAt: Date;
  cancelledAt: Date;
  cancelledBy: CancelledBy;
}): RefundComputation {
  const hoursBeforeStart = (args.startsAt.getTime() - args.cancelledAt.getTime()) / 3_600_000;
  if (args.cancelledBy !== 'REQUESTER') {
    return {
      refundBps: 10_000,
      refundPaise: args.paidPaise,
      retainedPaise: 0,
      hoursBeforeStart,
      reason: `${args.cancelledBy === 'PROVIDER' ? 'Provider' : 'Platform'} cancellation — full refund`,
    };
  }
  const tiers = [...args.policy.tiers].sort((a, b) => b.minHoursBefore - a.minHoursBefore);
  const tier = tiers.find((t) => hoursBeforeStart >= t.minHoursBefore);
  const refundBps = tier ? tier.refundBps : 0;
  const refundPaise = Math.round((args.paidPaise * refundBps) / 10_000);
  return {
    refundBps,
    refundPaise,
    retainedPaise: args.paidPaise - refundPaise,
    hoursBeforeStart,
    reason: tier
      ? `Cancelled ${Math.max(0, Math.floor(hoursBeforeStart))}h before start — ${refundBps / 100}% refund tier`
      : 'Cancelled after start — no refund tier applies',
  };
}

export function describePolicy(policy: CancellationPolicy): string[] {
  const tiers = [...policy.tiers].sort((a, b) => b.minHoursBefore - a.minHoursBefore);
  return tiers.map((t, i) =>
    t.minHoursBefore === 0
      ? `Within ${tiers[i - 1]?.minHoursBefore ?? 0}h of start: ${t.refundBps / 100}% refund`
      : `${t.minHoursBefore}h or more before start: ${t.refundBps / 100}% refund`,
  );
}

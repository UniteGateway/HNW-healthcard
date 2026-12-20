import { describe, expect, it } from 'vitest';
import { agentApplySchema, agentCommission, agentPayoutSplit, DEFAULT_AGENT_SETTINGS, effectiveRateBps, isAgentCode, maskInitials, releaseDate } from './agents';

describe('sales partner commission', () => {
  it('is a share of the pre-GST price, capped at 30%', () => {
    expect(agentCommission(2_499_00, 1000)).toBe(249_90);
    expect(agentCommission(1_000_00, 9000)).toBe(300_00);
    expect(agentCommission(0, 1000)).toBe(0);
  });
  it('uses the agreed override, else the plan rate', () => {
    expect(effectiveRateBps(DEFAULT_AGENT_SETTINGS, 'PLATINUM')).toBe(1500);
    expect(effectiveRateBps(DEFAULT_AGENT_SETTINGS, 'GOLD', 800)).toBe(800);
    expect(effectiveRateBps(DEFAULT_AGENT_SETTINGS, 'ELITE')).toBe(0);
  });
  it('splits payouts with TDS and holds for the cooling-off period', () => {
    expect(agentPayoutSplit(10_000_00, 200)).toEqual({ grossPaise: 10_000_00, tdsPaise: 200_00, netPaise: 9_800_00 });
    expect(releaseDate(new Date('2026-12-01T00:00:00Z'), 15).toISOString()).toBe('2026-12-16T00:00:00.000Z');
  });
  it('validates codes and applications', () => {
    expect(isAgentCode('hnwa-7k3p9q')).toBe(true);
    expect(isAgentCode('HNWA-O0I1LX')).toBe(false);
    expect(agentApplySchema.safeParse({ kind: 'BUSINESS', displayName: 'Asha', pan: 'ABCDE1234F', city: 'Pune', acceptCode: true }).success).toBe(false);
    expect(agentApplySchema.safeParse({ kind: 'INDIVIDUAL', displayName: 'Asha', pan: 'abcde1234f', city: 'Pune', acceptCode: true }).success).toBe(true);
    expect(agentApplySchema.safeParse({ kind: 'INDIVIDUAL', displayName: 'Asha', pan: 'ABCDE1234F', city: 'Pune', acceptCode: false }).success).toBe(false);
  });
  it('shows initials only', () => { expect(maskInitials('Aarav Sharma (Sample)')).toBe('A. S.'); });
});

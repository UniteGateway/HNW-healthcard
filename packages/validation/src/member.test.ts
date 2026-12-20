import { describe, expect, it } from 'vitest';
import { addressSchema, ageOn, canCardDeliveryMove, familyMemberProblem, identitySchema, recommendations, replacementBlocksOldCard, resolveNotificationPrefs, type RecommendationFacts } from './member';

const at = new Date('2026-12-13T10:00:00Z');
describe('ageOn', () => {
  it('counts whole years', () => {
    expect(ageOn('2008-12-14', at)).toBe(17);
    expect(ageOn('2008-12-13', at)).toBe(18);
  });
});

describe('family members', () => {
  it('needs consent for adults', () => {
    expect(familyMemberProblem({ relation: 'PARENT', dateOfBirth: '1960-01-01' }, at)).toMatch(/agree/);
    expect(familyMemberProblem({ relation: 'PARENT', dateOfBirth: '1960-01-01', adultConsent: true }, at)).toBeNull();
    expect(familyMemberProblem({ relation: 'CHILD', dateOfBirth: '2015-05-05' }, at)).toBeNull();
  });
  it('limits children to under 25', () => {
    expect(familyMemberProblem({ relation: 'CHILD', dateOfBirth: '1995-01-01', adultConsent: true }, at)).toMatch(/25/);
  });
});

describe('addresses and identity', () => {
  it('validates PIN codes', () => {
    expect(addressSchema.safeParse({ line1: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' }).success).toBe(true);
    expect(addressSchema.safeParse({ line1: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '011001' }).success).toBe(false);
  });
  it('only ever accepts the last 4 Aadhaar digits', () => {
    expect(identitySchema.safeParse({ docType: 'AADHAAR', number: '1234', nameOnDoc: 'A Sharma', consent: true }).success).toBe(true);
    expect(identitySchema.safeParse({ docType: 'AADHAAR', number: '123412341234', nameOnDoc: 'A Sharma', consent: true }).success).toBe(false);
    expect(identitySchema.safeParse({ docType: 'PAN', number: 'abcde1234f', nameOnDoc: 'A Sharma', consent: true }).success).toBe(true);
  });
});

describe('card delivery', () => {
  it('follows the courier lifecycle', () => {
    expect(canCardDeliveryMove('REQUESTED', 'PRINTED')).toBe(true);
    expect(canCardDeliveryMove('REQUESTED', 'DELIVERED')).toBe(false);
    expect(canCardDeliveryMove('DELIVERED', 'CANCELLED')).toBe(false);
  });
  it('blocks lost and stolen cards only', () => {
    expect(replacementBlocksOldCard('LOST')).toBe(true);
    expect(replacementBlocksOldCard('DAMAGED')).toBe(false);
  });
});

describe('notification preferences', () => {
  it('keeps required categories on in-app', () => {
    const p = resolveNotificationPrefs({ BOOKINGS: { inApp: false, email: false }, OFFERS: { email: true } });
    expect(p.BOOKINGS.inApp).toBe(true);
    expect(p.BOOKINGS.email).toBe(false);
    expect(p.OFFERS.email).toBe(true);
    expect(p.OFFERS.inApp).toBe(false);
  });
});

describe('recommendations', () => {
  const base: RecommendationFacts = { now: at, phoneVerified: true, emailVerified: true, profileComplete: true, hasAddress: true, twoFactor: true, passkeys: 0, membership: { status: 'ACTIVE', endsAt: new Date('2027-10-01'), familySeats: 0, tier: 'SILVER' }, familyCards: 0, familyMembers: 0, physicalCardRequested: true, unusedBenefits: [], followUpsDue: [], reportsUnseen: 0, dismissed: [] };
  it('is empty when everything is in order', () => expect(recommendations(base)).toEqual([]));
  it('puts an overdue follow-up first and explains why', () => {
    const r = recommendations({ ...base, emailVerified: false, followUpsDue: [{ kind: 'OPD', due: new Date('2026-12-10'), with: 'Dr A' }] });
    expect(r[0].title).toMatch(/overdue/);
    expect(r.every((x) => x.why.length > 0)).toBe(true);
  });
  it('flags renewal and free family seats, and respects dismissals', () => {
    const r = recommendations({ ...base, membership: { ...base.membership!, endsAt: new Date('2026-12-30'), familySeats: 2 }, dismissed: ['family-seats'] });
    expect(r.map((x) => x.id)).toContain('renew:2026-12-30');
    expect(r.map((x) => x.id)).not.toContain('family-seats');
  });
  it('ignores follow-ups more than 2 weeks away', () => {
    expect(recommendations({ ...base, followUpsDue: [{ kind: 'TELE', due: new Date('2027-02-01'), with: 'Dr B' }] })).toEqual([]);
  });
});

describe('identityNameMatches', () => {
  it('accepts the same name, extra middle names and initials', async () => {
    const { identityNameMatches } = await import('./member');
    expect(identityNameMatches('Aarav Sharma', 'Aarav Sharma (Sample)')).toBe(true);
    expect(identityNameMatches('Aarav Kumar Sharma', 'Aarav Sharma')).toBe(true);
    expect(identityNameMatches('A Sharma', 'Aarav Sharma')).toBe(true);
    expect(identityNameMatches('Rohan Mehta', 'Aarav Sharma')).toBe(false);
  });
});

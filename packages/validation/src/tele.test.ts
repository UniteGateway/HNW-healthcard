import { describe, expect, it } from 'vitest';
import { canTeleTransition, checkPrescription, effectiveStatus, expiresAt, isDue, prohibitedMatch, redFlagMatch, rxAllowed, teleRequestSchema, teleSplit } from './tele';

const now = new Date('2026-12-10T10:00:00Z');
describe('telemedicine rules', () => {
  it('treats a stale heartbeat as offline, except for sample doctors', () => {
    expect(effectiveStatus({ status: 'ONLINE', lastSeenAt: new Date(now.getTime() - 5 * 60_000) }, now)).toBe('ONLINE');
    expect(effectiveStatus({ status: 'ONLINE', lastSeenAt: new Date(now.getTime() - 20 * 60_000) }, now)).toBe('OFFLINE');
    expect(effectiveStatus({ status: 'BUSY', lastSeenAt: null }, now)).toBe('OFFLINE');
    expect(effectiveStatus({ status: 'ONLINE', lastSeenAt: null, isDemo: true }, now)).toBe('ONLINE');
    expect(effectiveStatus({ status: 'SCHEDULED', lastSeenAt: null }, now)).toBe('SCHEDULED');
  });
  it('expires and opens consultations by kind', () => {
    expect(expiresAt({ kind: 'INSTANT', queuedAt: now }).getTime() - now.getTime()).toBe(30 * 60_000);
    expect(expiresAt({ kind: 'SECOND_OPINION', queuedAt: now }).getTime() - now.getTime()).toBe(48 * 3_600_000);
    const at = new Date(now.getTime() + 60 * 60_000);
    expect(expiresAt({ kind: 'SCHEDULED', queuedAt: now, scheduledFor: at }).getTime() - at.getTime()).toBe(30 * 60_000);
    expect(isDue({ scheduledFor: at }, now)).toBe(false);
    expect(isDue({ scheduledFor: new Date(now.getTime() + 5 * 60_000) }, now)).toBe(true);
    expect(isDue({}, now)).toBe(true);
  });
  it('allows only forward status changes', () => {
    expect(canTeleTransition('WAITING', 'IN_CALL')).toBe(true);
    expect(canTeleTransition('COMPLETED', 'IN_CALL')).toBe(false);
    expect(canTeleTransition('IN_CALL', 'CANCELLED')).toBe(false);
  });
  it('splits the fee independently of prescribing', () => {
    expect(teleSplit(50_000)).toEqual({ feePaise: 50_000, platformFee: 5_000, gst: 900, providerNet: 44_100 });
  });
  it('limits medicines by consultation mode (List O / A / B)', () => {
    expect(rxAllowed('O', { mode: 'CHAT', followUp: false, inPersonSeen: false }).ok).toBe(true);
    expect(rxAllowed('A', { mode: 'AUDIO', followUp: false, inPersonSeen: false }).ok).toBe(false);
    expect(rxAllowed('A', { mode: 'VIDEO', followUp: false, inPersonSeen: false }).ok).toBe(true);
    expect(rxAllowed('A', { mode: 'AUDIO', followUp: true, inPersonSeen: false }).ok).toBe(true);
    expect(rxAllowed('B', { mode: 'VIDEO', followUp: false, inPersonSeen: true }).ok).toBe(false);
    expect(rxAllowed('B', { mode: 'AUDIO', followUp: true, inPersonSeen: true }).ok).toBe(true);
  });
  it('never allows controlled substances or prescriptions on a second opinion', () => {
    expect(prohibitedMatch('Alprazolam 0.5 mg')).toBe('alprazolam');
    expect(prohibitedMatch('Paracetamol')).toBeNull();
    const r = checkPrescription([{ name: 'Tramadol', list: 'O' }], { mode: 'VIDEO', followUp: false, inPersonSeen: false, kind: 'INSTANT' });
    expect(r.ok).toBe(false);
    expect(checkPrescription([{ name: 'Paracetamol', list: 'O' }], { mode: 'CHAT', followUp: false, inPersonSeen: false, kind: 'SECOND_OPINION' }).ok).toBe(false);
  });
  it('flags emergency symptoms', () => {
    expect(redFlagMatch('Sudden CHEST PAIN since morning')).toBe('chest pain');
    expect(redFlagMatch('mild cough for two days')).toBeNull();
  });
  it('validates the request form', () => {
    const base = { providerId: 'p', kind: 'INSTANT', mode: 'VIDEO', patientName: 'Asha', patientAge: 30, patientSex: 'FEMALE', complaint: 'Cough for 3 days', consent: true, idempotencyKey: 'abcdefgh12' };
    expect(teleRequestSchema.safeParse(base).success).toBe(true);
    expect(teleRequestSchema.safeParse({ ...base, consent: false }).success).toBe(false);
    expect(teleRequestSchema.safeParse({ ...base, patientAge: 9 }).success).toBe(false);
    expect(teleRequestSchema.safeParse({ ...base, patientAge: 9, guardianName: 'Ravi' }).success).toBe(true);
    expect(teleRequestSchema.safeParse({ ...base, kind: 'SECOND_OPINION' }).success).toBe(false);
    expect(teleRequestSchema.safeParse({ ...base, kind: 'SCHEDULED' }).success).toBe(false);
  });
});

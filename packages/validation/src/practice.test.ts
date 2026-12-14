import { describe, expect, it } from 'vitest';
import { canManageRole, canOrderFromVisit, isTestOrderCode, lastMonths, orgProfileSchema, testOrderSchema } from './practice';

describe('practice rules', () => {
  it('owners manage every role, admins only staff and viewers', () => {
    expect(canManageRole('OWNER', 'OWNER')).toBe(true);
    expect(canManageRole('ADMIN', 'STAFF')).toBe(true);
    expect(canManageRole('ADMIN', 'VIEWER')).toBe(true);
    expect(canManageRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canManageRole('ADMIN', 'OWNER')).toBe(false);
    expect(canManageRole('STAFF', 'VIEWER')).toBe(false);
    expect(canManageRole(null, 'VIEWER')).toBe(false);
  });
  it('scans need a clinical reason', () => {
    const scan = { items: [{ name: 'MRI brain', category: 'IMAGING', modality: 'MRI' }] };
    expect(testOrderSchema.safeParse(scan).success).toBe(false);
    expect(testOrderSchema.safeParse({ ...scan, clinicalReason: 'Persistent headache with new weakness' }).success).toBe(true);
    expect(testOrderSchema.safeParse({ items: [{ name: 'HbA1c', category: 'PATHOLOGY' }] }).success).toBe(true);
  });
  it('rejects duplicate tests and a scan type outside imaging', () => {
    expect(testOrderSchema.safeParse({ items: [{ name: 'CBC', category: 'PATHOLOGY' }, { name: 'cbc', category: 'PATHOLOGY' }] }).success).toBe(false);
    expect(testOrderSchema.safeParse({ items: [{ name: 'X', category: 'PATHOLOGY', modality: 'CT' }], clinicalReason: 'long enough reason' }).success).toBe(false);
  });
  it('orders only within a week of the visit', () => {
    const now = new Date('2026-12-14T10:00:00Z');
    expect(canOrderFromVisit(null, now)).toBe(true);
    expect(canOrderFromVisit(new Date('2026-12-10T10:00:00Z'), now)).toBe(true);
    expect(canOrderFromVisit(new Date('2026-12-01T10:00:00Z'), now)).toBe(false);
  });
  it('recognises test order codes and month keys', () => {
    expect(isTestOrderCode('hnw-to-000004')).toBe(true);
    expect(isTestOrderCode('HNW-RX-000004')).toBe(false);
    expect(lastMonths(3, new Date('2026-01-15T00:00:00Z'))).toEqual(['2025-11', '2025-12', '2026-01']);
  });
  it('validates the hospital profile', () => {
    expect(orgProfileSchema.safeParse({ contactEmail: 'x', contactPhone: '1', addressLine: 'a' }).success).toBe(false);
    expect(orgProfileSchema.safeParse({ contactEmail: 'desk@example.com', contactPhone: '+91 20 4000 1000', addressLine: '12 Hospital Road' }).success).toBe(true);
  });
});

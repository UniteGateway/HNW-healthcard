import { describe, expect, it } from 'vitest';
import { canLabTransition, canMemberCancelLab, labBookingSchema, labSplit, labTestSchema, needsPrescription, resultFlag, slotKindFor, sniffMime } from './labs';

const blood = { category: 'PATHOLOGY' as const, modality: null, requiresPrescription: false, homeCollection: true, sampleType: 'BLOOD' as const };
const mri = { category: 'IMAGING' as const, modality: 'MRI' as const, requiresPrescription: false, homeCollection: false, sampleType: 'NONE' as const };

describe('labs', () => {
  it('requires a prescription for MRI/CT/X-ray even if the lab forgot to flag it', () => {
    expect(needsPrescription(mri)).toBe(true);
    expect(needsPrescription({ requiresPrescription: false, modality: 'ULTRASOUND' })).toBe(false);
    expect(needsPrescription({ requiresPrescription: true, modality: null })).toBe(true);
  });
  it('picks the slot kind and refuses mixed or home scans', () => {
    expect(slotKindFor([blood], true)).toEqual({ kind: 'HOME_COLLECTION' });
    expect(slotKindFor([blood], false)).toEqual({ kind: 'LAB_VISIT' });
    expect(slotKindFor([mri], false)).toEqual({ kind: 'IMAGING' });
    expect('error' in slotKindFor([mri], true)).toBe(true);
    expect('error' in slotKindFor([mri, blood], false)).toBe(true);
    expect('error' in slotKindFor([{ ...blood, homeCollection: false }], true)).toBe(true);
  });
  it('flags results against the reference range', () => {
    expect(resultFlag({ low: 70, high: 100 }, '120')).toBe('HIGH');
    expect(resultFlag({ low: 70, high: 100 }, 65)).toBe('LOW');
    expect(resultFlag({ low: 70, high: 100 }, '85')).toBe('NORMAL');
    expect(resultFlag({}, 'Negative')).toBe('NA');
  });
  it('splits fees and allows cancellation only 2 h ahead', () => {
    expect(labSplit(100000)).toEqual({ platformFee: 10000, gst: 1800, providerNet: 88200 });
    const now = new Date('2026-12-10T08:00:00Z');
    expect(canMemberCancelLab(new Date('2026-12-10T10:00:00Z'), now)).toBe(true);
    expect(canMemberCancelLab(new Date('2026-12-10T09:30:00Z'), now)).toBe(false);
    expect(canLabTransition('BOOKED', 'REPORT_READY')).toBe(false);
    expect(canLabTransition('COLLECTED', 'REPORT_READY')).toBe(true);
  });
  it('validates tests and bookings', () => {
    expect(labTestSchema.safeParse({ code: 'MRI-BRAIN', name: 'MRI brain', category: 'IMAGING', modality: 'MRI', sampleType: 'NONE', homeCollection: true, turnaroundHours: 24, pricePaise: 500000 }).success).toBe(false);
    const base = { labId: 'l', testIds: ['t'], slotId: 's', patientName: 'Asha', patientAge: 30, patientSex: 'FEMALE', phone: '9876543210', prepAcknowledged: true, consent: true, idempotencyKey: 'abcdefgh12' };
    expect(labBookingSchema.safeParse(base).success).toBe(true);
    expect(labBookingSchema.safeParse({ ...base, home: true }).success).toBe(false);
    expect(labBookingSchema.safeParse({ ...base, patientAge: 9 }).success).toBe(false);
  });
  it('recognises real file types', () => {
    expect(sniffMime(new TextEncoder().encode('%PDF-1.4 x'))).toBe('application/pdf');
    expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffMime(new TextEncoder().encode('<html>'))).toBe(null);
  });
});

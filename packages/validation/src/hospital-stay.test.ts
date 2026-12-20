import { describe, expect, it } from 'vitest';
import { admitBlockers, billBalance, billTotals, canMovePreauth, checklistFor, nextAdmissionStatus, preauthDecided, assistanceRequestSchema, billItemSchema } from './hospital-stay';

describe('hospital stay', () => {
  it('moves admissions only along allowed steps', () => {
    expect(nextAdmissionStatus('REQUESTED', 'ACCEPT')).toBe('PRE_ADMISSION');
    expect(nextAdmissionStatus('PRE_ADMISSION', 'ADMIT')).toBe('ADMITTED');
    expect(nextAdmissionStatus('ADMITTED', 'CANCEL')).toBeNull();
    expect(nextAdmissionStatus('REQUESTED', 'DISCHARGE')).toBeNull();
    expect(nextAdmissionStatus('DISCHARGED', 'CLOSE')).toBe('CLOSED');
  });
  it('builds the checklist for the payment mode', () => {
    expect(checklistFor('SELF_PAY').some((c) => c.key === 'INSURANCE_CARD')).toBe(false);
    expect(checklistFor('REIMBURSEMENT').some((c) => c.key === 'PREAUTH')).toBe(false);
    expect(checklistFor('CASHLESS').some((c) => c.key === 'PREAUTH')).toBe(true);
  });
  it('blocks admission until hospital items are done', () => {
    expect(admitBlockers('SELF_PAY', []).map((b) => b.key)).toEqual(['ADMITTING_DOCTOR', 'BED_ASSIGNED', 'CONSENT_FORMS']);
    const done = ['ADMITTING_DOCTOR', 'BED_ASSIGNED', 'CONSENT_FORMS'].map((key) => ({ key, done: true }));
    expect(admitBlockers('SELF_PAY', done)).toHaveLength(0);
    expect(admitBlockers('CASHLESS', done).map((b) => b.key)).toEqual(['PREAUTH']);
    // member items never block
    expect(admitBlockers('SELF_PAY', done.concat([{ key: 'ID_PROOF', done: false }]))).toHaveLength(0);
  });
  it('totals a bill with per-line tax', () => {
    const t = billTotals([
      { category: 'ROOM', quantity: 3, unitPaise: 600_000, taxBps: 500 },
      { category: 'MEDICINE', quantity: 1, unitPaise: 250_000, taxBps: 0 },
    ]);
    expect(t.subtotalPaise).toBe(2_050_000);
    expect(t.taxPaise).toBe(90_000);
    expect(t.totalPaise).toBe(2_140_000);
    expect(t.byCategory[0]).toMatchObject({ category: 'ROOM', totalPaise: 1_890_000 });
  });
  it('works out what the patient still owes', () => {
    expect(billBalance(100_000, [{ source: 'PATIENT', amountPaise: 20_000 }], 50_000)).toMatchObject({ insurerPendingPaise: 50_000, patientDuePaise: 30_000, settled: false });
    expect(billBalance(100_000, [{ source: 'PATIENT', amountPaise: 50_000 }, { source: 'INSURER', amountPaise: 50_000 }], 50_000)).toMatchObject({ patientDuePaise: 0, insurerPendingPaise: 0, settled: true });
    // insurer approval above the bill never makes the patient owe less than zero
    expect(billBalance(10_000, [], 90_000)).toMatchObject({ insurerPendingPaise: 10_000, patientDuePaise: 0 });
    expect(billBalance(0, []).settled).toBe(false);
    // a deposit already paid reduces what the insurer still owes
    expect(billBalance(100_000, [{ source: 'PATIENT', amountPaise: 30_000 }], 500_000)).toMatchObject({ insurerPendingPaise: 70_000, patientDuePaise: 0 });
  });
  it('follows the pre-authorisation steps', () => {
    expect(canMovePreauth('NOT_STARTED', 'APPROVED')).toBe(false);
    expect(canMovePreauth('REQUESTED', 'APPROVED')).toBe(true);
    expect(canMovePreauth('APPROVED', 'FINAL_APPROVED')).toBe(true);
    expect(canMovePreauth('FINAL_APPROVED', 'REQUESTED')).toBe(false);
    expect(preauthDecided('REJECTED')).toBe(true);
    expect(preauthDecided('QUERY')).toBe(false);
  });
  it('validates requests and bill lines', () => {
    const base = { hospitalOrgId: 'h', patientName: 'Asha', patientAge: 40, patientSex: 'FEMALE', reason: 'Planned knee surgery', plannedFor: new Date(), paymentMode: 'SELF_PAY', notEmergency: true, consent: true };
    expect(assistanceRequestSchema.safeParse(base).success).toBe(true);
    expect(assistanceRequestSchema.safeParse({ ...base, notEmergency: false }).success).toBe(false);
    expect(assistanceRequestSchema.safeParse({ ...base, patientAge: 9 }).success).toBe(false);
    expect(billItemSchema.safeParse({ category: 'ROOM', description: 'Room', quantity: 1, unitPaise: 100, taxBps: 700 }).success).toBe(false);
  });
});

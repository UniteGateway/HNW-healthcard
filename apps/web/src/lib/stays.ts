export interface StayListRow {
  id: string;
  code: string;
  source: 'BED_BOOKING' | 'ASSISTANCE';
  status: string;
  statusLabel: string;
  plannedFor: string;
  ward: string | null;
  paymentMode: string;
  hospitalName?: string;
  patientName?: string;
  patientAge?: number;
  admittedAt: string | null;
  dischargedAt: string | null;
  createdAt: string;
  billTotalPaise?: number;
  patientDuePaise?: number;
  finalised?: boolean;
}

export interface BillItem { id: string; category: string; categoryLabel: string; description: string; quantity: number; unitPaise: number; taxBps: number; amountPaise: number; voided: boolean; createdAt: string }
export interface BillPayment { id: string; source: 'PATIENT' | 'INSURER'; method: string; amountPaise: number; reference: string | null; at: string }
export interface Bill {
  finalisedAt: string | null;
  items: BillItem[];
  payments: BillPayment[];
  totals: { subtotalPaise: number; taxPaise: number; totalPaise: number; byCategory: Array<{ category: string; label: string; totalPaise: number }> };
  balance: { totalPaise: number; paidByPatientPaise: number; paidByInsurerPaise: number; insurerPendingPaise: number; patientDuePaise: number; settled: boolean };
}
export interface Preauth { status: string; label: string; approvedPaise?: number; history: Array<{ at: string; status: string; approvedPaise?: number; note?: string }> }
export interface Discharge {
  admissionDiagnosis: string;
  finalDiagnosis: string;
  procedures?: string;
  hospitalCourse: string;
  conditionAtDischarge: string;
  medicines: Array<{ name: string; dose: string; frequency: string; days: number }>;
  followUp: string;
  instructions: string;
  warningSigns: string;
  signedBy: string;
  registration: string | null;
  signedAt: string;
}
export interface Stay {
  viewer: 'MEMBER' | 'HOSPITAL';
  id: string;
  code: string;
  source: 'BED_BOOKING' | 'ASSISTANCE';
  status: string;
  statusLabel: string;
  hospital: { id: string; displayName: string; city: string; addressLine: string; contactPhone: string } | null;
  patient: { patientName: string; patientAge: number; patientSex: string; guardianName?: string; reason: string };
  plannedFor: string;
  instructions: string | null;
  estimatePaise: number | null;
  ward: string | null;
  admittingDoctor: { id: string; fullName: string; specialty: string | null } | null;
  checklist: Array<{ key: string; label: string; party: 'MEMBER' | 'HOSPITAL'; requiredToAdmit: boolean; done: boolean; at: string | null }>;
  admitBlockers: string[];
  paymentMode: 'SELF_PAY' | 'CASHLESS' | 'REIMBURSEMENT';
  paymentModeLabel: string;
  insurance: { insurerName: string | null; policyLast4: string | null; planName: string | null; policyId: string | null; onHnw: boolean; preauth: Preauth | null; claim: { id: string; code: string; status: string; type: string; approvedPaise: number | null } | null; documents: string[] };
  booking: { id: string; code: string; status: string; totalPaise: number; paidPaise: number; refundedPaise: number; startsAt: string; endsAt: string } | null;
  discharge: (Discharge & { signer: { id: string; fullName: string } | null }) | null;
  medicalRecordId: string | null;
  bill: Bill;
  declineReason: string | null;
  cancelReason: string | null;
  admittedAt: string | null;
  dischargedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  isDemo: boolean;
  doctors?: Array<{ id: string; fullName: string; specialty: string | null }>;
}

export const stayTone = (s: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' =>
  s === 'CLOSED' ? 'success' : s === 'ADMITTED' ? 'info' : s === 'DECLINED' || s === 'CANCELLED' ? 'neutral' : s === 'REQUESTED' ? 'warning' : 'info';

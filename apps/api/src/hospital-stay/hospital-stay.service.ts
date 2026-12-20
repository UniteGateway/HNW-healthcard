import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Admission, Prisma } from '@prisma/client';
import type { z } from 'zod';
import {
  ADMISSION_CHECKLIST,
  ADMISSION_STATUS_LABELS,
  BILL_CATEGORY_LABELS,
  OPEN_ADMISSION,
  PAYMENT_MODE_LABELS,
  PREAUTH_LABELS,
  REIMBURSEMENT_DOCUMENTS,
  admitBlockers,
  billBalance,
  billTotals,
  canMovePreauth,
  checklistFor,
  formatINR,
  nextAdmissionStatus,
  preauthDecided,
  type AdmissionAction,
  type AdmissionStatus,
  type AssistanceRequestInput,
  type BillCategory,
  type DischargeSummaryInput,
  type PaymentMode,
  type PaymentSource,
  type PreauthStatus,
  type StayChecklistState,
  type admissionAcceptSchema,
  type admissionAdmitSchema,
  type admissionPaymentModeSchema,
  type billItemSchema,
  type billPaymentSchema,
  type preauthUpdateSchema,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import { isSupport, requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { ComplianceService } from '../providers/compliance.service';
import { WealthService } from '../wealth/wealth.service';

const DAY = 86_400_000;
const DOCTOR_ROLES = ['PHYSICIAN', 'SURGEON'] as const;

interface PatientDetails {
  patientName: string;
  patientAge: number;
  patientSex: string;
  guardianName?: string;
  reason: string;
}
interface PreauthState {
  status: PreauthStatus;
  approvedPaise?: number;
  history: Array<{ at: string; status: PreauthStatus; approvedPaise?: number; note?: string }>;
}
interface InsuranceState {
  insurerName?: string;
  policyLast4?: string;
  preauth?: PreauthState;
}
type DischargeSummary = Omit<DischargeSummaryInput, 'signingProfessionalId'> & { signedBy: string; registration: string | null; signedAt: string };

/** New admission code: AD + 6 digits. */
async function newCode(tx: Tx) {
  return `AD${String(await nextSequence(tx, 'admission')).padStart(6, '0')}`;
}

@Injectable()
export class HospitalStayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly compliance: ComplianceService,
    private readonly wealth: WealthService,
  ) {}

  /* ------------------------------ helpers ------------------------------ */

  private insurance(a: Pick<Admission, 'insurance'>): InsuranceState {
    return (a.insurance ?? {}) as unknown as InsuranceState;
  }
  private checklist(a: Pick<Admission, 'checklist'>): StayChecklistState[] {
    return (a.checklist ?? []) as unknown as StayChecklistState[];
  }
  private setItem(list: StayChecklistState[], key: string, done: boolean, by: 'MEMBER' | 'HOSPITAL') {
    const rest = list.filter((i) => i.key !== key);
    return [...rest, { key, done, at: new Date().toISOString(), by }];
  }
  private move(a: Admission, action: AdmissionAction): AdmissionStatus {
    const to = nextAdmissionStatus(a.status as AdmissionStatus, action);
    if (!to) throw new ConflictException(`This stay is ${ADMISSION_STATUS_LABELS[a.status as AdmissionStatus].toLowerCase()} — that step isn’t possible now.`);
    return to;
  }

  /** Loads an admission for a hospital staff member (at least `min`). */
  private async forHospital(user: AuthUser, id: string, min: 'VIEWER' | 'STAFF' = 'STAFF') {
    const a = await this.prisma.admission.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Admission not found');
    requireOrgRole(user, a.hospitalOrgId, min);
    return a;
  }
  private async forMember(user: AuthUser, id: string) {
    const a = await this.prisma.admission.findFirst({ where: { id, userId: user.id } });
    if (!a) throw new NotFoundException('Admission not found');
    return a;
  }

  private async verifiedDoctor(orgId: string, professionalId: string, at = new Date()) {
    const p = await this.prisma.professional.findFirst({ where: { id: professionalId, orgId, role: { in: [...DOCTOR_ROLES] } } });
    if (!p) throw new BadRequestException('Choose a doctor from this hospital.');
    if (p.verificationStatus !== 'VERIFIED') throw new BadRequestException(`${p.fullName}’s credentials aren’t verified yet.`);
    if (!(await this.compliance.professionalCheck(p, at)).ok) throw new BadRequestException(`${p.fullName}’s registration or credentials have lapsed. Renew them before they sign or admit.`);
    return p;
  }

  private async bill(a: Admission) {
    const [items, payments] = await Promise.all([
      this.prisma.admissionBillItem.findMany({ where: { admissionId: a.id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.admissionPayment.findMany({ where: { admissionId: a.id }, orderBy: { createdAt: 'asc' } }),
    ]);
    const live = items.filter((i) => !i.voidedAt);
    const totals = billTotals(live.map((i) => ({ category: i.category as BillCategory, quantity: i.quantity, unitPaise: i.unitPaise, taxBps: i.taxBps })));
    const pre = this.insurance(a).preauth;
    const approved = a.paymentMode === 'CASHLESS' && pre && ['APPROVED', 'PARTIAL', 'FINAL_APPROVED'].includes(pre.status) ? (pre.approvedPaise ?? 0) : 0;
    const balance = billBalance(totals.totalPaise, payments.map((p) => ({ source: p.source as PaymentSource, amountPaise: p.amountPaise })), approved);
    return {
      finalisedAt: a.billFinalisedAt,
      items: items.map((i) => ({ id: i.id, category: i.category, categoryLabel: BILL_CATEGORY_LABELS[i.category as BillCategory] ?? i.category, description: i.description, quantity: i.quantity, unitPaise: i.unitPaise, taxBps: i.taxBps, amountPaise: i.quantity * i.unitPaise + Math.round((i.quantity * i.unitPaise * i.taxBps) / 10_000), voided: !!i.voidedAt, createdAt: i.createdAt })),
      payments: payments.map((p) => ({ id: p.id, source: p.source, method: p.method, amountPaise: p.amountPaise, reference: p.reference, at: p.createdAt })),
      totals,
      balance,
    };
  }

  private async present(a: Admission, viewer: 'MEMBER' | 'HOSPITAL') {
    const [org, booking, admitting, signer, policy, claim] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: a.hospitalOrgId }, select: { id: true, displayName: true, city: true, addressLine: true, contactPhone: true } }),
      a.bookingId ? this.prisma.booking.findUnique({ where: { id: a.bookingId }, select: { id: true, code: true, status: true, totalPaise: true, paidPaise: true, refundedPaise: true, startsAt: true, endsAt: true } }) : null,
      a.admittingProfessionalId ? this.prisma.professional.findUnique({ where: { id: a.admittingProfessionalId }, select: { id: true, fullName: true, specialty: true } }) : null,
      a.signingProfessionalId ? this.prisma.professional.findUnique({ where: { id: a.signingProfessionalId }, select: { id: true, fullName: true } }) : null,
      a.policyId ? this.prisma.insurancePolicy.findUnique({ where: { id: a.policyId } }) : null,
      a.claimId ? this.prisma.insuranceClaim.findUnique({ where: { id: a.claimId }, select: { id: true, code: true, status: true, type: true, approvedPaise: true } }) : null,
    ]);
    const mode = a.paymentMode as PaymentMode;
    const state = this.checklist(a);
    const ins = this.insurance(a);
    const items = checklistFor(mode).map((c) => {
      const s = state.find((x) => x.key === c.key);
      return { key: c.key, label: c.label, party: c.party, requiredToAdmit: c.requiredToAdmit, done: !!s?.done, at: s?.at ?? null };
    });
    const policyDetails = policy ? decryptJson<{ insurerName?: string; policyNumber?: string; planName?: string }>(policy.cipher) : null;
    const bill = await this.bill(a);
    return {
      id: a.id,
      code: a.code,
      source: a.source,
      status: a.status,
      statusLabel: ADMISSION_STATUS_LABELS[a.status as AdmissionStatus],
      hospital: org,
      patient: decryptJson<PatientDetails>(a.patientCipher),
      plannedFor: a.plannedFor,
      instructions: a.instructionsCipher ? decryptJson<string>(a.instructionsCipher) : null,
      estimatePaise: a.estimatePaise,
      ward: a.ward,
      admittingDoctor: admitting,
      checklist: items,
      admitBlockers: a.status === 'PRE_ADMISSION' ? admitBlockers(mode, state).map((b) => b.label) : [],
      paymentMode: mode,
      paymentModeLabel: PAYMENT_MODE_LABELS[mode],
      insurance: {
        insurerName: policyDetails?.insurerName ?? ins.insurerName ?? null,
        policyLast4: policyDetails?.policyNumber ? policyDetails.policyNumber.slice(-4) : ins.policyLast4 ?? null,
        planName: policyDetails?.planName ?? null,
        policyId: a.policyId,
        onHnw: policy?.source === 'HNW' && !!policy.orgId,
        preauth: ins.preauth ? { ...ins.preauth, label: PREAUTH_LABELS[ins.preauth.status] } : null,
        claim,
        documents: mode === 'REIMBURSEMENT' ? REIMBURSEMENT_DOCUMENTS : [],
      },
      booking,
      discharge: a.dischargeCipher ? { ...decryptJson<DischargeSummary>(a.dischargeCipher), signer } : null,
      medicalRecordId: viewer === 'MEMBER' ? a.medicalRecordId : null,
      bill,
      declineReason: a.declineReason,
      cancelReason: a.cancelReason,
      admittedAt: a.admittedAt,
      dischargedAt: a.dischargedAt,
      closedAt: a.closedAt,
      createdAt: a.createdAt,
      isDemo: a.isDemo,
    };
  }

  private listRow(a: Admission, hospitalName?: string, withPatient = false) {
    const p = withPatient ? decryptJson<PatientDetails>(a.patientCipher) : null;
    return {
      id: a.id,
      code: a.code,
      source: a.source,
      status: a.status,
      statusLabel: ADMISSION_STATUS_LABELS[a.status as AdmissionStatus],
      plannedFor: a.plannedFor,
      ward: a.ward,
      paymentMode: a.paymentMode,
      hospitalName,
      patientName: p?.patientName,
      patientAge: p?.patientAge,
      admittedAt: a.admittedAt,
      dischargedAt: a.dischargedAt,
      createdAt: a.createdAt,
    };
  }

  /* ------------------------------ member ------------------------------ */

  async requestAssistance(user: AuthUser, input: AssistanceRequestInput) {
    const org = await this.prisma.organization.findFirst({ where: { id: input.hospitalOrgId, type: 'HOSPITAL', verificationStatus: 'VERIFIED' } });
    if (!org) throw new NotFoundException('Hospital not found');
    if (!(await this.compliance.orgCheck(org)).ok) throw new BadRequestException('This hospital isn’t taking HNW requests right now.');
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    if (input.plannedFor < day || input.plannedFor.getTime() > Date.now() + 90 * DAY) throw new BadRequestException('Choose a date from today up to 90 days ahead.');
    const open = await this.prisma.admission.count({ where: { userId: user.id, status: { in: OPEN_ADMISSION } } });
    if (open >= 3) throw new ConflictException('You already have 3 open hospital stays. Finish or cancel one first.');
    let insurerName: string | undefined;
    if (input.policyId) {
      const pol = await this.prisma.insurancePolicy.findFirst({ where: { id: input.policyId, userId: user.id, status: 'ACTIVE' } });
      if (!pol) throw new BadRequestException('Choose one of your active policies.');
      insurerName = decryptJson<{ insurerName?: string }>(pol.cipher).insurerName;
    } else if (input.paymentMode !== 'SELF_PAY') {
      // Members can add the insurer details later from the insurance page.
    }
    const a = await this.prisma.$transaction(async (tx) => {
      await tx.consentRecord.create({ data: { userId: user.id, purpose: 'DATA_SHARING', version: `v1:${org.id}:admission`, granted: true } });
      const row = await tx.admission.create({
        data: {
          code: await newCode(tx),
          userId: user.id,
          hospitalOrgId: org.id,
          source: 'ASSISTANCE',
          status: 'REQUESTED',
          patientCipher: encryptJson({ patientName: input.patientName, patientAge: input.patientAge, patientSex: input.patientSex, guardianName: input.guardianName || undefined, reason: input.reason } satisfies PatientDetails),
          plannedFor: input.plannedFor,
          paymentMode: input.paymentMode,
          policyId: input.policyId || null,
          insurance: { insurerName, preauth: input.paymentMode === 'CASHLESS' ? { status: 'NOT_STARTED', history: [] } : undefined } as unknown as Prisma.InputJsonValue,
        },
      });
      await this.audit.log({ actorUserId: user.id, action: 'admission.requested', entityType: 'Admission', entityId: row.id, orgId: org.id }, tx);
      await this.notify.notifyOrg(org.id, `Admission request ${row.code}`, `A member asked for help with a planned stay on ${input.plannedFor.toDateString()}.`, `/partner/${org.id}/admissions/${row.id}`, tx);
      return row;
    });
    return this.present(a, 'MEMBER');
  }

  async mine(user: AuthUser) {
    const rows = await this.prisma.admission.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 50 });
    const orgs = await this.prisma.organization.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.hospitalOrgId))] } }, select: { id: true, displayName: true } });
    const names = new Map(orgs.map((o) => [o.id, o.displayName]));
    const bills = await Promise.all(rows.map((r) => this.bill(r)));
    return rows.map((r, i) => ({ ...this.listRow(r, names.get(r.hospitalOrgId), true), billTotalPaise: bills[i].totals.totalPaise, patientDuePaise: bills[i].balance.patientDuePaise, finalised: !!r.billFinalisedAt }));
  }

  async detail(user: AuthUser, id: string) {
    const a = await this.prisma.admission.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Admission not found');
    if (a.userId === user.id) return { viewer: 'MEMBER' as const, ...(await this.present(a, 'MEMBER')) };
    // HNW support never sees patient details; only the member and the hospital do.
    if (isSupport(user) && !user.memberships.some((m) => m.orgId === a.hospitalOrgId)) throw new NotFoundException('Admission not found');
    requireOrgRole(user, a.hospitalOrgId, 'VIEWER');
    await this.audit.log({ actorUserId: user.id, action: 'admission.viewed', entityType: 'Admission', entityId: a.id, orgId: a.hospitalOrgId });
    const doctors = await this.prisma.professional.findMany({ where: { orgId: a.hospitalOrgId, role: { in: [...DOCTOR_ROLES] }, verificationStatus: 'VERIFIED' }, select: { id: true, fullName: true, specialty: true }, orderBy: { fullName: 'asc' } });
    return { viewer: 'HOSPITAL' as const, doctors, ...(await this.present(a, 'HOSPITAL')) };
  }

  async memberChecklist(user: AuthUser, id: string, key: string, done: boolean) {
    const a = await this.forMember(user, id);
    const def = ADMISSION_CHECKLIST.find((c) => c.key === key);
    if (!def || def.party !== 'MEMBER') throw new BadRequestException('The hospital ticks that item.');
    if (!['REQUESTED', 'PRE_ADMISSION', 'ADMITTED'].includes(a.status)) throw new ConflictException('This stay is finished.');
    const updated = await this.prisma.admission.update({ where: { id }, data: { checklist: this.setItem(this.checklist(a), key, done, 'MEMBER') as unknown as Prisma.InputJsonValue } });
    return this.present(updated, 'MEMBER');
  }

  async setPaymentMode(user: AuthUser, id: string, input: z.infer<typeof admissionPaymentModeSchema>) {
    const a = await this.forMember(user, id);
    if (!['REQUESTED', 'PRE_ADMISSION'].includes(a.status)) throw new ConflictException('The payment method can only change before admission. Ask the hospital’s insurance desk.');
    let insurerName = input.insurerName || undefined;
    let policyLast4 = input.policyLast4 || undefined;
    if (input.policyId) {
      const pol = await this.prisma.insurancePolicy.findFirst({ where: { id: input.policyId, userId: user.id, status: 'ACTIVE' } });
      if (!pol) throw new BadRequestException('Choose one of your active policies.');
      const d = decryptJson<{ insurerName?: string; policyNumber?: string }>(pol.cipher);
      insurerName = d.insurerName;
      policyLast4 = d.policyNumber?.slice(-4);
    }
    if (input.paymentMode !== 'SELF_PAY' && !insurerName) throw new BadRequestException('Choose your policy or type the insurer’s name.');
    const prev = this.insurance(a);
    const keepPreauth = a.paymentMode === 'CASHLESS' && input.paymentMode === 'CASHLESS' && prev.preauth;
    const insurance: InsuranceState = input.paymentMode === 'SELF_PAY' ? {} : { insurerName, policyLast4, preauth: input.paymentMode === 'CASHLESS' ? (keepPreauth ? prev.preauth : { status: 'NOT_STARTED', history: [] }) : undefined };
    const checklist = this.checklist(a).filter((c) => c.key !== 'PREAUTH' || input.paymentMode === 'CASHLESS');
    const updated = await this.prisma.admission.update({
      where: { id },
      data: { paymentMode: input.paymentMode, policyId: input.policyId || null, insurance: insurance as unknown as Prisma.InputJsonValue, checklist: checklist as unknown as Prisma.InputJsonValue },
    });
    await this.notify.notifyOrg(a.hospitalOrgId, `${a.code}: payment method changed`, `The patient chose: ${PAYMENT_MODE_LABELS[input.paymentMode]}.`, `/partner/${a.hospitalOrgId}/admissions/${a.id}`);
    return this.present(updated, 'MEMBER');
  }

  async memberCancel(user: AuthUser, id: string, reason: string) {
    const a = await this.forMember(user, id);
    if (a.source === 'BED_BOOKING') throw new BadRequestException('Cancel the bed booking instead — its refund rules apply.');
    const to = this.move(a, 'CANCEL');
    const updated = await this.prisma.admission.update({ where: { id }, data: { status: to, cancelReason: reason, cancelledBy: 'MEMBER' } });
    await this.audit.log({ actorUserId: user.id, action: 'admission.cancelled', entityType: 'Admission', entityId: id, orgId: a.hospitalOrgId });
    await this.notify.notifyOrg(a.hospitalOrgId, `${a.code} cancelled`, 'The patient cancelled this planned stay.', `/partner/${a.hospitalOrgId}/admissions/${a.id}`);
    return this.present(updated, 'MEMBER');
  }

  /** Reports a claim to an insurer on HNW, using this stay's details. */
  async fileClaim(user: AuthUser, id: string, consent: boolean) {
    const a = await this.forMember(user, id);
    if (a.paymentMode === 'SELF_PAY' || !a.policyId) throw new BadRequestException('Choose an insurance policy for this stay first.');
    if (a.claimId) throw new ConflictException('A claim is already filed for this stay.');
    if (!['PRE_ADMISSION', 'ADMITTED', 'DISCHARGED', 'CLOSED'].includes(a.status)) throw new ConflictException('The hospital hasn’t accepted this stay yet.');
    if (a.paymentMode === 'REIMBURSEMENT' && !a.billFinalisedAt) throw new ConflictException('Reimbursement claims need the final bill. Wait for the hospital to issue it.');
    const [org, bill] = await Promise.all([this.prisma.organization.findUniqueOrThrow({ where: { id: a.hospitalOrgId } }), this.bill(a)]);
    const p = decryptJson<PatientDetails>(a.patientCipher);
    const amount = bill.totals.totalPaise || a.estimatePaise || 0;
    if (amount <= 0) throw new BadRequestException('The hospital hasn’t shared an estimate or bill yet.');
    if (!consent) throw new BadRequestException('You must agree to share these details with your insurer');
    const claim = await this.wealth.createClaim(user, {
      policyId: a.policyId,
      type: a.paymentMode === 'CASHLESS' ? 'CASHLESS' : 'REIMBURSEMENT',
      hospitalName: org.displayName,
      admissionDate: a.admittedAt ?? a.plannedFor,
      dischargeDate: a.dischargedAt ?? undefined,
      amountPaise: amount,
      reason: p.reason.slice(0, 500),
      consent: true,
    });
    const updated = await this.prisma.admission.update({ where: { id }, data: { claimId: claim.id } });
    return this.present(updated, 'MEMBER');
  }

  /* ------------------------------ hospital ------------------------------ */

  async hospitalList(user: AuthUser, orgId: string, status?: string) {
    requireOrgRole(user, orgId, 'VIEWER');
    const where: Prisma.AdmissionWhereInput = { hospitalOrgId: orgId, ...(status === 'OPEN' ? { status: { in: OPEN_ADMISSION } } : status ? { status } : {}) };
    const [rows, counts, bedRequests] = await Promise.all([
      this.prisma.admission.findMany({ where, orderBy: [{ plannedFor: 'asc' }], take: 100 }),
      this.prisma.admission.groupBy({ by: ['status'], where: { hospitalOrgId: orgId }, _count: { _all: true } }),
      this.prisma.booking.findMany({
        where: { providerOrgId: orgId, resource: { vertical: 'HOSPITAL_BED' }, status: { in: ['REQUESTED', 'CONTRACT_PENDING', 'PAYMENT_PENDING', 'AWAITING_ADMISSION_CONFIRMATION'] } },
        select: { id: true, code: true, status: true, urgency: true, requesterType: true, startsAt: true, bedVerifiedAt: true, resource: { select: { title: true } } },
        orderBy: { startsAt: 'asc' },
        take: 50,
      }),
    ]);
    await this.audit.log({ actorUserId: user.id, action: 'admission.list_viewed', entityType: 'Organization', entityId: orgId, orgId });
    return {
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
      admissions: rows.map((r) => this.listRow(r, undefined, true)),
      bedRequests,
    };
  }

  async accept(user: AuthUser, id: string, input: z.infer<typeof admissionAcceptSchema>) {
    const a = await this.forHospital(user, id);
    const to = this.move(a, 'ACCEPT');
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    if (input.plannedFor < day) throw new BadRequestException('The admission date can’t be in the past.');
    const updated = await this.prisma.admission.update({ where: { id }, data: { status: to, plannedFor: input.plannedFor, instructionsCipher: encryptJson(input.instructions), estimatePaise: input.estimatePaise ?? null } });
    await this.audit.log({ actorUserId: user.id, action: 'admission.accepted', entityType: 'Admission', entityId: id, orgId: a.hospitalOrgId });
    await this.notify.notifyUsers([a.userId], `${a.code}: the hospital can admit you`, `Planned for ${input.plannedFor.toDateString()}. Read the instructions and tick your checklist.`, `/hospitals/admission-assistance?id=${a.id}`);
    return this.present(updated, 'HOSPITAL');
  }

  async decline(user: AuthUser, id: string, reason: string) {
    const a = await this.forHospital(user, id);
    const to = this.move(a, 'DECLINE');
    const updated = await this.prisma.admission.update({ where: { id }, data: { status: to, declineReason: reason } });
    await this.audit.log({ actorUserId: user.id, action: 'admission.declined', entityType: 'Admission', entityId: id, orgId: a.hospitalOrgId });
    await this.notify.notifyUsers([a.userId], `${a.code}: the hospital can’t take this stay`, reason, `/hospitals/admission-assistance?id=${a.id}`);
    return this.present(updated, 'HOSPITAL');
  }

  async hospitalCancel(user: AuthUser, id: string, reason: string) {
    const a = await this.forHospital(user, id);
    if (a.source === 'BED_BOOKING') throw new BadRequestException('Cancel the bed booking instead — the member’s refund depends on it.');
    const to = this.move(a, 'CANCEL');
    const updated = await this.prisma.admission.update({ where: { id }, data: { status: to, cancelReason: reason, cancelledBy: 'HOSPITAL' } });
    await this.notify.notifyUsers([a.userId], `${a.code} cancelled by the hospital`, reason, `/hospitals/admission-assistance?id=${a.id}`);
    return this.present(updated, 'HOSPITAL');
  }

  async hospitalChecklist(user: AuthUser, id: string, key: string, done: boolean) {
    const a = await this.forHospital(user, id);
    const def = ADMISSION_CHECKLIST.find((c) => c.key === key);
    if (!def || def.party !== 'HOSPITAL') throw new BadRequestException('The patient ticks that item.');
    if (key === 'PREAUTH') throw new BadRequestException('This is ticked when you record the insurer’s pre-authorisation decision.');
    if (!['PRE_ADMISSION', 'ADMITTED'].includes(a.status)) throw new ConflictException('Accept the request first.');
    const updated = await this.prisma.admission.update({ where: { id }, data: { checklist: this.setItem(this.checklist(a), key, done, 'HOSPITAL') as unknown as Prisma.InputJsonValue } });
    return this.present(updated, 'HOSPITAL');
  }

  async admit(user: AuthUser, id: string, input: z.infer<typeof admissionAdmitSchema>) {
    const a = await this.forHospital(user, id);
    const to = this.move(a, 'ADMIT');
    if (a.plannedFor.getTime() - Date.now() > DAY) throw new ConflictException('Admit on the planned day (at most a day early). Change the date first if the patient is coming sooner.');
    const doc = await this.verifiedDoctor(a.hospitalOrgId, input.admittingProfessionalId);
    let list = this.setItem(this.checklist(a), 'ADMITTING_DOCTOR', true, 'HOSPITAL');
    list = this.setItem(list, 'BED_ASSIGNED', true, 'HOSPITAL');
    const blockers = admitBlockers(a.paymentMode as PaymentMode, list);
    if (blockers.length) throw new ConflictException(`Before admitting: ${blockers.map((b) => b.label.toLowerCase()).join('; ')}.`);
    const updated = await this.prisma.admission.update({ where: { id }, data: { status: to, ward: input.ward, admittingProfessionalId: doc.id, admittedAt: new Date(), checklist: list as unknown as Prisma.InputJsonValue } });
    await this.audit.log({ actorUserId: user.id, action: 'admission.admitted', entityType: 'Admission', entityId: id, orgId: a.hospitalOrgId });
    await this.notify.notifyUsers([a.userId], `${a.code}: admitted`, `Ward ${input.ward}, under ${doc.fullName}.`, `/hospitals/admission-assistance?id=${a.id}`);
    return this.present(updated, 'HOSPITAL');
  }

  async preauth(user: AuthUser, id: string, input: z.infer<typeof preauthUpdateSchema>) {
    const a = await this.forHospital(user, id);
    if (a.paymentMode !== 'CASHLESS') throw new BadRequestException('The patient hasn’t chosen cashless for this stay.');
    if (!['PRE_ADMISSION', 'ADMITTED', 'DISCHARGED'].includes(a.status)) throw new ConflictException('Accept the request first.');
    const ins = this.insurance(a);
    const cur = ins.preauth ?? { status: 'NOT_STARTED' as PreauthStatus, history: [] };
    if (!canMovePreauth(cur.status, input.status)) throw new ConflictException(`From “${PREAUTH_LABELS[cur.status]}” you can’t move to “${PREAUTH_LABELS[input.status]}”.`);
    const needsAmount = ['APPROVED', 'PARTIAL', 'FINAL_APPROVED'].includes(input.status);
    if (needsAmount && !input.approvedPaise) throw new BadRequestException('Enter the amount the insurer approved.');
    if (input.status === 'FINAL_APPROVED' && a.status !== 'DISCHARGED') throw new ConflictException('Final approval comes after discharge.');
    const next: PreauthState = {
      status: input.status,
      approvedPaise: needsAmount ? input.approvedPaise : input.status === 'REJECTED' ? 0 : cur.approvedPaise,
      history: [...cur.history, { at: new Date().toISOString(), status: input.status, approvedPaise: needsAmount ? input.approvedPaise : undefined, note: input.note || undefined }],
    };
    let list = this.checklist(a);
    if (preauthDecided(input.status)) list = this.setItem(list, 'PREAUTH', true, 'HOSPITAL');
    const updated = await this.prisma.admission.update({ where: { id }, data: { insurance: { ...ins, preauth: next } as unknown as Prisma.InputJsonValue, checklist: list as unknown as Prisma.InputJsonValue } });
    await this.audit.log({ actorUserId: user.id, action: 'admission.preauth_updated', entityType: 'Admission', entityId: id, orgId: a.hospitalOrgId, metadata: { status: input.status } });
    await this.notify.notifyUsers([a.userId], `${a.code}: insurance update`, `${PREAUTH_LABELS[input.status]}${needsAmount ? ` — ${formatINR(input.approvedPaise!)}` : ''}.`, `/hospitals/insurance-coordination?id=${a.id}`);
    return this.present(updated, 'HOSPITAL');
  }

  async discharge(user: AuthUser, id: string, input: DischargeSummaryInput) {
    const a = await this.forHospital(user, id);
    const to = this.move(a, 'DISCHARGE');
    const doc = await this.verifiedDoctor(a.hospitalOrgId, input.signingProfessionalId);
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: a.hospitalOrgId } });
    const { signingProfessionalId: _s, ...body } = input;
    const summary: DischargeSummary = { ...body, signedBy: doc.fullName, registration: doc.registrationNumber ? `${doc.registrationCouncil ?? ''} ${doc.registrationNumber}`.trim() : null, signedAt: new Date().toISOString() };
    const text = [
      `Discharge summary — ${org.displayName}`,
      `Admission diagnosis: ${summary.admissionDiagnosis}`,
      `Final diagnosis: ${summary.finalDiagnosis}`,
      summary.procedures ? `Procedures: ${summary.procedures}` : '',
      `Course in hospital: ${summary.hospitalCourse}`,
      `Condition at discharge: ${summary.conditionAtDischarge}`,
      summary.medicines.length ? `Medicines: ${summary.medicines.map((m) => `${m.name} ${m.dose}, ${m.frequency} for ${m.days} days`).join('; ')}` : '',
      `Follow-up: ${summary.followUp}`,
      `Instructions: ${summary.instructions}`,
      `Come back at once if: ${summary.warningSigns}`,
      `Signed by ${summary.signedBy}${summary.registration ? ` (${summary.registration})` : ''}`,
    ].filter(Boolean).join('\n');
    const updated = await this.prisma.$transaction(async (tx) => {
      const rec = await tx.medicalRecord.create({ data: { userId: a.userId, kind: 'DISCHARGE_SUMMARY', source: 'HNW_HOSPITAL', title: `Discharge summary — ${org.displayName}`, recordDate: new Date(), provider: org.displayName, notesCipher: encryptJson({ notes: text }), isDemo: a.isDemo } });
      const row = await tx.admission.update({ where: { id }, data: { status: to, dischargeCipher: encryptJson(summary), signingProfessionalId: doc.id, dischargedAt: new Date(), medicalRecordId: rec.id } });
      await this.audit.log({ actorUserId: user.id, action: 'admission.discharge_written', entityType: 'Admission', entityId: id, orgId: a.hospitalOrgId }, tx);
      await this.notify.notifyUsers([a.userId], `${a.code}: discharged`, 'Your discharge summary is ready and saved to your medical records.', `/hospitals/discharge-summary?id=${a.id}`, tx);
      return row;
    });
    return this.present(updated, 'HOSPITAL');
  }

  async addBillItem(user: AuthUser, id: string, input: z.infer<typeof billItemSchema>) {
    const a = await this.forHospital(user, id);
    if (!['ADMITTED', 'DISCHARGED'].includes(a.status)) throw new ConflictException('Bill items can be added once the patient is admitted.');
    if (a.billFinalisedAt) throw new ConflictException('The final bill is issued and can’t change.');
    const count = await this.prisma.admissionBillItem.count({ where: { admissionId: id, voidedAt: null } });
    if (count >= 200) throw new ConflictException('A bill can have at most 200 lines.');
    await this.prisma.admissionBillItem.create({ data: { admissionId: id, category: input.category, description: input.description, quantity: input.quantity, unitPaise: input.unitPaise, taxBps: input.taxBps, addedById: user.id } });
    return this.present(a, 'HOSPITAL');
  }

  async voidBillItem(user: AuthUser, id: string, itemId: string) {
    const a = await this.forHospital(user, id);
    if (a.billFinalisedAt) throw new ConflictException('The final bill is issued and can’t change.');
    const item = await this.prisma.admissionBillItem.findFirst({ where: { id: itemId, admissionId: id, voidedAt: null } });
    if (!item) throw new NotFoundException('Bill line not found');
    await this.prisma.admissionBillItem.update({ where: { id: itemId }, data: { voidedAt: new Date() } });
    return this.present(a, 'HOSPITAL');
  }

  async finaliseBill(user: AuthUser, id: string) {
    const a = await this.forHospital(user, id);
    if (a.status !== 'DISCHARGED') throw new ConflictException('Issue the final bill after discharge.');
    if (a.billFinalisedAt) throw new ConflictException('The final bill is already issued.');
    const bill = await this.bill(a);
    if (bill.totals.totalPaise <= 0) throw new BadRequestException('Add the bill lines first.');
    const updated = await this.prisma.admission.update({ where: { id }, data: { billFinalisedAt: new Date() } });
    await this.audit.log({ actorUserId: user.id, action: 'admission.bill_finalised', entityType: 'Admission', entityId: id, orgId: a.hospitalOrgId, metadata: { totalPaise: bill.totals.totalPaise } });
    await this.notify.notifyUsers([a.userId], `${a.code}: final bill ${formatINR(bill.totals.totalPaise)}`, bill.balance.patientDuePaise > 0 ? `You owe the hospital ${formatINR(bill.balance.patientDuePaise)}.` : 'Nothing more is due from you.', `/hospitals/billing?id=${a.id}`);
    return this.closeIfSettled(updated);
  }

  async recordPayment(user: AuthUser, id: string, input: z.infer<typeof billPaymentSchema>) {
    const a = await this.forHospital(user, id);
    if (!['ADMITTED', 'DISCHARGED'].includes(a.status)) throw new ConflictException('Payments can be recorded once the patient is admitted.');
    if (input.source === 'INSURER' && (a.paymentMode === 'SELF_PAY' || input.method !== 'INSURER_SETTLEMENT')) throw new BadRequestException('Insurer payments must be an insurer settlement on an insured stay.');
    if (input.source === 'PATIENT' && input.method === 'INSURER_SETTLEMENT') throw new BadRequestException('Choose how the patient paid.');
    if (a.billFinalisedAt) {
      const bill = await this.bill(a);
      const remaining = bill.totals.totalPaise - bill.balance.paidByPatientPaise - bill.balance.paidByInsurerPaise;
      if (input.amountPaise > remaining) throw new BadRequestException(`Only ${formatINR(Math.max(0, remaining))} is outstanding on the final bill.`);
    }
    await this.prisma.admissionPayment.create({ data: { admissionId: id, source: input.source, method: input.method, amountPaise: input.amountPaise, reference: input.reference || null, recordedById: user.id } });
    await this.audit.log({ actorUserId: user.id, action: 'admission.payment_recorded', entityType: 'Admission', entityId: id, orgId: a.hospitalOrgId, metadata: { source: input.source, amountPaise: input.amountPaise } });
    if (input.source === 'PATIENT') await this.notify.notifyUsers([a.userId], `${a.code}: payment received`, `The hospital recorded ${formatINR(input.amountPaise)} from you.`, `/hospitals/billing?id=${a.id}`);
    return this.closeIfSettled(a);
  }

  private async closeIfSettled(a: Admission) {
    const fresh = await this.prisma.admission.findUniqueOrThrow({ where: { id: a.id } });
    if (fresh.status === 'DISCHARGED' && fresh.billFinalisedAt) {
      const bill = await this.bill(fresh);
      if (bill.balance.settled) {
        const closed = await this.prisma.admission.update({ where: { id: a.id }, data: { status: 'CLOSED', closedAt: new Date() } });
        await this.notify.notifyUsers([a.userId], `${a.code}: bill settled`, 'Your hospital bill is fully paid. Take care.', `/hospitals/billing?id=${a.id}`);
        return this.present(closed, 'HOSPITAL');
      }
    }
    return this.present(fresh, 'HOSPITAL');
  }

  /* ------------------------------ bed booking hooks ------------------------------ */

  /** Called when a hospital confirms a member's bed booking: opens the stay record. */
  static async openFromBooking(tx: Tx, booking: { id: string; code: string; providerOrgId: string; requesterUserId: string; requesterType: string; startsAt: Date; isDemo?: boolean }, patientCiphertext: string | null) {
    if (booking.requesterType !== 'MEMBER') return null;
    if (await tx.admission.findUnique({ where: { bookingId: booking.id } })) return null;
    const p = patientCiphertext ? decryptJson<{ patientName: string; ageYears: number; sex: string; clinicalSummary: string }>(patientCiphertext) : null;
    return tx.admission.create({
      data: {
        code: await newCode(tx),
        userId: booking.requesterUserId,
        hospitalOrgId: booking.providerOrgId,
        bookingId: booking.id,
        source: 'BED_BOOKING',
        status: 'PRE_ADMISSION',
        patientCipher: encryptJson({ patientName: p?.patientName ?? 'Patient', patientAge: p?.ageYears ?? 0, patientSex: p?.sex ?? 'OTHER', reason: p?.clinicalSummary ?? `Bed booking ${booking.code}` } satisfies PatientDetails),
        plannedFor: booking.startsAt,
        instructionsCipher: encryptJson(`Bring the booking code ${booking.code} to the admission desk.`),
      },
    });
  }

  /** Called when a bed booking is cancelled before admission. */
  static async cancelForBooking(tx: Tx, bookingId: string, by: string) {
    await tx.admission.updateMany({ where: { bookingId, status: { in: ['REQUESTED', 'PRE_ADMISSION'] } }, data: { status: 'CANCELLED', cancelReason: 'The bed booking was cancelled.', cancelledBy: by } });
  }
}

import type {
  CredentialType,
  EquipmentClass,
  OrgType,
  RequesterType,
  ResourceKind,
  StaffRole,
  BedType,
} from './enums';
import { DOCTOR_ROLES } from './enums';

/* ------------------------------------------------------------------------------------------------
 * Credential requirements
 * ---------------------------------------------------------------------------------------------- */

/** Credentials an organisation must hold (verified, unexpired) before any listing can go live. */
export const ORG_REQUIRED_CREDENTIALS: Record<OrgType, CredentialType[]> = {
  HOSPITAL: ['CLINICAL_ESTABLISHMENT_REGISTRATION', 'FIRE_NOC', 'BIOMEDICAL_WASTE_AUTHORIZATION'],
  DIAGNOSTIC_LAB: ['CLINICAL_ESTABLISHMENT_REGISTRATION', 'BIOMEDICAL_WASTE_AUTHORIZATION'],
  EQUIPMENT_OWNER: ['BUSINESS_REGISTRATION', 'GST_REGISTRATION'],
  STAFFING_AGENCY: ['BUSINESS_REGISTRATION'],
  DOCTOR_PRACTICE: ['MEDICAL_REGISTRATION'],
  PHARMACY: ['DRUG_LICENCE_RETAIL', 'GST_REGISTRATION'],
  SELLER: ['BUSINESS_REGISTRATION', 'GST_REGISTRATION'],
  CORPORATE: ['BUSINESS_REGISTRATION', 'GST_REGISTRATION'],
  BLOOD_BANK: ['BLOOD_CENTRE_LICENCE', 'BIOMEDICAL_WASTE_AUTHORIZATION'],
  SCHOOL: ['SCHOOL_RECOGNITION'],
  FINANCIAL_PARTNER: ['BUSINESS_REGISTRATION', 'FINANCIAL_REGULATOR_LICENCE'],
  KIOSK_OPERATOR: ['BUSINESS_REGISTRATION', 'GST_REGISTRATION'],
  HNW: [],
};

const SPECIALIST_ROLES: StaffRole[] = ['SURGEON', 'ANAESTHESIOLOGIST', 'INTENSIVIST', 'RADIOLOGIST', 'PATHOLOGIST'];

/** Credentials an individual professional must hold before they can be listed or engaged. */
export function professionalRequiredCredentials(role: StaffRole): CredentialType[] {
  if (DOCTOR_ROLES.includes(role)) {
    const req: CredentialType[] = ['MEDICAL_REGISTRATION', 'PROFESSIONAL_INDEMNITY'];
    if (SPECIALIST_ROLES.includes(role)) req.push('SPECIALIST_QUALIFICATION');
    return req;
  }
  if (role === 'NURSE') return ['NURSING_REGISTRATION'];
  if (role === 'CAREGIVER') return [];
  if (role === 'PHARMACIST') return ['PHARMACIST_REGISTRATION'];
  return ['ALLIED_HEALTH_REGISTRATION'];
}

export interface ResourceAttributesLike {
  equipmentClass?: EquipmentClass | null;
  bedType?: BedType | null;
  staffRole?: StaffRole | null;
}

/** Resource-level documents (OT sterility, AERB licences, calibration…) required before a listing goes live. */
export function resourceRequiredCredentials(kind: ResourceKind, attrs: ResourceAttributesLike): CredentialType[] {
  switch (kind) {
    case 'OT_SUITE':
      return ['OT_STERILITY_REPORT', 'INFECTION_CONTROL_AUDIT'];
    case 'EQUIPMENT_TIME':
    case 'EQUIPMENT_RENTAL':
    case 'LAB_TEST_CAPACITY': {
      const c = attrs.equipmentClass;
      if (!c) return kind === 'LAB_TEST_CAPACITY' ? [] : ['CALIBRATION_CERTIFICATE'];
      if (c === 'IMAGING_RADIATION') return ['AERB_LICENSE', 'CALIBRATION_CERTIFICATE'];
      if (c === 'ULTRASOUND') return ['PCPNDT_REGISTRATION', 'CALIBRATION_CERTIFICATE'];
      if (c === 'HOME_CARE') return [];
      return ['CALIBRATION_CERTIFICATE'];
    }
    default:
      return [];
  }
}

export interface HeldCredential {
  type: CredentialType;
  status: string; // VerificationStatus
  expiresAt?: Date | string | null;
}

export interface CredentialEvaluation {
  ok: boolean;
  missing: CredentialType[];
  pending: CredentialType[];
  expired: CredentialType[];
  expiringSoon: CredentialType[];
}

/** A credential satisfies a requirement only when it is VERIFIED by HNW and not expired at `at`. */
export function evaluateCredentials(
  required: CredentialType[],
  held: HeldCredential[],
  at: Date = new Date(),
  soonDays = 30,
): CredentialEvaluation {
  const res: CredentialEvaluation = { ok: true, missing: [], pending: [], expired: [], expiringSoon: [] };
  for (const type of required) {
    const ofType = held.filter((h) => h.type === type);
    const valid = ofType.find(
      (h) => h.status === 'VERIFIED' && (!h.expiresAt || new Date(h.expiresAt).getTime() > at.getTime()),
    );
    if (valid) {
      if (valid.expiresAt && new Date(valid.expiresAt).getTime() - at.getTime() < soonDays * 86_400_000) {
        res.expiringSoon.push(type);
      }
      continue;
    }
    res.ok = false;
    if (ofType.some((h) => h.status === 'VERIFIED')) res.expired.push(type);
    else if (ofType.some((h) => h.status === 'PENDING')) res.pending.push(type);
    else res.missing.push(type);
  }
  return res;
}

/* ------------------------------------------------------------------------------------------------
 * Booking compliance checklist
 * ---------------------------------------------------------------------------------------------- */

export type ChecklistCategory =
  | 'PROFESSIONAL_CREDENTIALS'
  | 'FACILITY_LICENSING'
  | 'CLINICAL_GOVERNANCE'
  | 'STAFFING'
  | 'EQUIPMENT_READINESS'
  | 'INFECTION_CONTROL'
  | 'REGULATORY_APPROVAL'
  | 'BED_VERIFICATION'
  | 'CLINICAL_ORDER'
  | 'PATIENT_CONSENT';

export type ChecklistParty = 'SYSTEM' | 'REQUESTER' | 'PROVIDER';

export interface ChecklistItemTemplate {
  code: string;
  category: ChecklistCategory;
  party: ChecklistParty;
  label: string;
  description: string;
  required: boolean;
  /** Attestation must include a reference (registration number, document id, named clinician…). */
  requiresReference: boolean;
}

/** System checks evaluated by the server — never self-attested. */
export const SYSTEM_CHECKS = {
  PROVIDER_FACILITY_LICENSED: 'PROVIDER_FACILITY_LICENSED',
  REQUESTER_ORG_VERIFIED: 'REQUESTER_ORG_VERIFIED',
  RESOURCE_DOCUMENTS_VALID: 'RESOURCE_DOCUMENTS_VALID',
  PROFESSIONAL_CREDENTIALS_VERIFIED: 'PROFESSIONAL_CREDENTIALS_VERIFIED',
  BED_VERIFIED_BY_HOSPITAL: 'BED_VERIFIED_BY_HOSPITAL',
} as const;

export interface ChecklistContext {
  kind: ResourceKind;
  requesterType: RequesterType;
  attributes: ResourceAttributesLike & { requiresClinicalOrder?: boolean };
}

const item = (
  code: string,
  category: ChecklistCategory,
  party: ChecklistParty,
  label: string,
  description: string,
  requiresReference = false,
  required = true,
): ChecklistItemTemplate => ({ code, category, party, label, description, required, requiresReference });

const sys = {
  facility: item(
    SYSTEM_CHECKS.PROVIDER_FACILITY_LICENSED,
    'FACILITY_LICENSING',
    'SYSTEM',
    'Provider facility licensing verified',
    'Provider organisation is HNW-verified and its mandatory licences (facility registration, fire NOC, bio-medical waste etc.) are current.',
  ),
  requesterOrg: item(
    SYSTEM_CHECKS.REQUESTER_ORG_VERIFIED,
    'FACILITY_LICENSING',
    'SYSTEM',
    'Requesting organisation verified',
    'The requesting hospital / organisation is HNW-verified with current licences.',
  ),
  resourceDocs: item(
    SYSTEM_CHECKS.RESOURCE_DOCUMENTS_VALID,
    'EQUIPMENT_READINESS',
    'SYSTEM',
    'Listing documents current',
    'Resource-level documents (OT sterility report, infection control audit, AERB / PC-PNDT licence, calibration) are verified and unexpired.',
  ),
  professional: item(
    SYSTEM_CHECKS.PROFESSIONAL_CREDENTIALS_VERIFIED,
    'PROFESSIONAL_CREDENTIALS',
    'SYSTEM',
    'Professional credentials verified',
    'Council registration, specialist qualification and indemnity (as applicable) are HNW-verified and unexpired.',
  ),
  bed: item(
    SYSTEM_CHECKS.BED_VERIFIED_BY_HOSPITAL,
    'BED_VERIFICATION',
    'SYSTEM',
    'Bed availability verified by hospital',
    'A hospital user has physically verified that the requested bed category is available. Verification expires and must be repeated before admission is confirmed.',
  ),
};

const regulatory = (party: ChecklistParty) =>
  item(
    'REGULATORY_APPROVALS',
    'REGULATORY_APPROVAL',
    party,
    'Applicable regulatory approvals',
    'All approvals applicable to this engagement are in place (e.g. THOTA for transplantation, MTP Act, ART Act, PC-PNDT, AERB). Enter the approval reference, or "Not applicable" with the reason.',
    true,
  );

export function buildChecklist(ctx: ChecklistContext): ChecklistItemTemplate[] {
  const b2b = ctx.requesterType === 'ORGANIZATION';
  const eq = ctx.attributes.equipmentClass;
  const out: ChecklistItemTemplate[] = [];
  switch (ctx.kind) {
    case 'OT_SUITE':
      out.push(sys.facility, sys.resourceDocs, sys.requesterOrg);
      out.push(
        item('OPERATING_SURGEON_CREDENTIALS', 'PROFESSIONAL_CREDENTIALS', 'REQUESTER', 'Operating surgeon credentials',
          'Name, medical council and registration number of the operating surgeon, with specialist qualification.', true),
        item('ANAESTHESIA_COVER', 'STAFFING', 'REQUESTER', 'Anaesthesiologist assigned',
          'Name and registration number of the anaesthesiologist responsible for the case.', true),
        item('CLINICAL_GOVERNANCE_RESPONSIBLE', 'CLINICAL_GOVERNANCE', 'REQUESTER', 'Clinical governance accepted',
          'Named responsible consultant accepts the host facility\'s clinical governance, incident reporting, WHO surgical safety checklist and emergency escalation protocols.', true),
        item('PATIENT_CONSENT_RESPONSIBILITY', 'PATIENT_CONSENT', 'REQUESTER', 'Informed consent responsibility',
          'The operating team will obtain and document procedure-specific informed consent before surgery.'),
        regulatory('REQUESTER'),
        item('VISITING_TEAM_PRIVILEGED', 'PROFESSIONAL_CREDENTIALS', 'PROVIDER', 'Visiting team credentialed & privileged',
          'Host facility has reviewed the visiting surgeon and anaesthesiologist credentials and granted temporary privileges.'),
        item('OT_STAFFING_CONFIRMED', 'STAFFING', 'PROVIDER', 'OT staffing confirmed',
          'Scrub nurse, circulating nurse, OT technician and recovery (PACU) nursing are rostered for the slot.', true),
        item('OT_EQUIPMENT_READY', 'EQUIPMENT_READINESS', 'PROVIDER', 'Equipment readiness check',
          'Anaesthesia workstation, monitors, defibrillator, suction, OT lights and procedure instruments checked and functional.', true),
        item('OT_INFECTION_CONTROL', 'INFECTION_CONTROL', 'PROVIDER', 'Infection control confirmed',
          'Theatre terminal cleaning, air handling / HEPA status and CSSD sterilisation cycle confirmed per infection control policy.'),
        item('OT_EMERGENCY_BACKUP', 'CLINICAL_GOVERNANCE', 'PROVIDER', 'Emergency back-up available',
          'ICU / HDU bed escalation pathway and blood bank access arranged for the procedure.'),
      );
      break;

    case 'STAFF_PROFESSIONAL':
      out.push(sys.facility, sys.professional);
      if (b2b) {
        out.push(
          sys.requesterOrg,
          item('SCOPE_OF_WORK', 'CLINICAL_GOVERNANCE', 'REQUESTER', 'Scope of work & supervision',
            'Department, duties, shift pattern and the supervising consultant at the host facility.', true),
          item('HOST_PRIVILEGING', 'CLINICAL_GOVERNANCE', 'REQUESTER', 'Host privileging',
            'Host facility will credential and privilege the professional under its medical staff bylaws before first shift.'),
          item('HOST_INDUCTION', 'INFECTION_CONTROL', 'REQUESTER', 'Induction & infection control briefing',
            'Professional will receive site induction covering infection control, fire safety and emergency codes.'),
        );
      } else {
        out.push(
          item('CARE_PLAN', 'CLINICAL_ORDER', 'REQUESTER', 'Treating doctor\'s care instructions',
            'Reference to the treating doctor\'s prescription / care plan that the home-care professional will follow.', true),
          item('HOME_SAFETY', 'INFECTION_CONTROL', 'REQUESTER', 'Home environment & consent',
            'Patient (or guardian) consents to home visits; basic hygiene and safety arrangements are in place.'),
        );
      }
      out.push(
        item('FITNESS_AND_AVAILABILITY', 'STAFFING', 'PROVIDER', 'Fitness & duty-hours confirmed',
          'Professional confirmed available, fit for duty and within safe working-hour limits; no conflicting engagement.'),
        item('INDEMNITY_CONFIRMED', 'PROFESSIONAL_CREDENTIALS', 'PROVIDER', 'Indemnity cover for engagement',
          'Professional indemnity cover is valid for the engagement period and scope.', false, ctx.attributes.staffRole !== 'CAREGIVER'),
      );
      break;

    case 'BED_POOL':
      out.push(sys.facility, sys.bed);
      if (b2b) out.push(sys.requesterOrg);
      out.push(
        item('PATIENT_CLINICAL_SUMMARY', 'CLINICAL_ORDER', 'REQUESTER', 'Referral & clinical summary',
          b2b
            ? 'Referral note from the treating consultant with current clinical status for the admitting team.'
            : 'Referral or advice for admission from a registered medical practitioner. HNW does not decide whether admission is needed.',
          true),
        item('PATIENT_CONSENT', 'PATIENT_CONSENT', 'REQUESTER', 'Consent to share information',
          'Patient or legal guardian consents to sharing the clinical summary with the admitting hospital.'),
      );
      if (b2b) {
        out.push(
          item('TRANSFER_PROTOCOL', 'CLINICAL_GOVERNANCE', 'REQUESTER', 'Inter-facility transfer protocol',
            'Appropriate transport (ALS / BLS ambulance), accompanying staff and clinical handover arranged.'),
        );
      }
      out.push(
        item('ADMITTING_CONSULTANT', 'CLINICAL_GOVERNANCE', 'PROVIDER', 'Admitting consultant accepted',
          'A named admitting consultant has reviewed the referral and accepted the patient.', true),
        item('BED_STAFFING', 'STAFFING', 'PROVIDER', 'Staffing for bed category',
          'Nursing ratio and on-call medical cover appropriate to the bed category (e.g. ICU 1:1 / 1:2) are in place.'),
      );
      break;

    case 'LAB_TEST_CAPACITY':
      out.push(sys.facility);
      if (eq) out.push(sys.resourceDocs);
      if (b2b) {
        out.push(
          sys.requesterOrg,
          item('SAMPLE_CHAIN_OF_CUSTODY', 'CLINICAL_GOVERNANCE', 'REQUESTER', 'Sample handling & chain of custody',
            'Sample collection, labelling, cold-chain transport and turnaround responsibilities agreed for outsourced testing.'),
        );
      }
      if (!b2b || ctx.attributes.requiresClinicalOrder) {
        out.push(
          item('CLINICAL_ORDER', 'CLINICAL_ORDER', 'REQUESTER', 'Clinical order / prescription',
            'Valid order from a registered medical practitioner for the requested investigation(s). Imaging is performed only when clinically indicated.',
            true, !!ctx.attributes.requiresClinicalOrder || eq === 'IMAGING_RADIATION' || eq === 'ULTRASOUND'),
        );
      }
      out.push(
        item('QC_CONFIRMED', 'EQUIPMENT_READINESS', 'PROVIDER', 'Quality control in date',
          'Internal QC / calibration for the analysers or modality used is current.'),
      );
      if (eq === 'ULTRASOUND') out.push(regulatory('PROVIDER'));
      break;

    case 'EQUIPMENT_TIME':
      out.push(sys.facility, sys.resourceDocs, sys.requesterOrg);
      out.push(
        item('QUALIFIED_OPERATOR', 'PROFESSIONAL_CREDENTIALS', 'REQUESTER', 'Qualified operator & reporting clinician',
          'Named technologist / radiographer operating the equipment and the registered clinician reporting results.', true),
        item('CLINICAL_ORDERS', 'CLINICAL_ORDER', 'REQUESTER', 'Studies against valid clinical orders',
          'Each study performed in the booked time will be against a valid clinical order.'),
        regulatory('REQUESTER'),
        item('EQUIPMENT_READY', 'EQUIPMENT_READINESS', 'PROVIDER', 'Equipment ready',
          'Daily QA / warm-up done and equipment functional for the booked window.'),
      );
      if (eq === 'IMAGING_RADIATION') {
        out.push(
          item('RADIATION_SAFETY', 'REGULATORY_APPROVAL', 'PROVIDER', 'Radiation safety officer cover',
            'Radiation Safety Officer coverage and personnel dosimetry are in place for the booked window.', true),
        );
      }
      break;

    case 'EQUIPMENT_RENTAL':
      out.push(sys.resourceDocs);
      if (b2b) {
        out.push(
          sys.requesterOrg,
          item('SITE_READINESS', 'EQUIPMENT_READINESS', 'REQUESTER', 'Site readiness',
            'Power, space, gas supply and (where applicable) radiation shielding at the receiving site are ready.'),
          item('QUALIFIED_OPERATOR', 'PROFESSIONAL_CREDENTIALS', 'REQUESTER', 'Qualified operator',
            'Trained, qualified staff will operate the equipment.', true),
        );
        if (eq === 'IMAGING_RADIATION' || eq === 'ULTRASOUND') out.push(regulatory('REQUESTER'));
      } else {
        out.push(
          item('PRESCRIPTION', 'CLINICAL_ORDER', 'REQUESTER', 'Prescription for home equipment',
            'Prescription from a registered medical practitioner (e.g. oxygen therapy flow-rate and duration).', true),
        );
      }
      out.push(
        item('EQUIPMENT_SERVICED', 'EQUIPMENT_READINESS', 'PROVIDER', 'Serviced & sanitised',
          'Unit serviced, tested and disinfected before dispatch.'),
        item('INSTALLATION_TRAINING', 'STAFFING', 'PROVIDER', 'Installation & user training',
          'Installation and a usage / safety demonstration will be provided on delivery.'),
      );
      break;
  }
  return out;
}

export interface ChecklistState {
  code: string;
  party: ChecklistParty;
  required: boolean;
  satisfied: boolean;
}

export function checklistGaps(items: ChecklistState[], party?: ChecklistParty): string[] {
  return items.filter((i) => i.required && !i.satisfied && (!party || i.party === party)).map((i) => i.code);
}

/** Hours a hospital bed verification stays valid. Re-verification is needed before admission confirmation. */
export const BED_VERIFICATION_VALIDITY_HOURS = 2;

export function isBedVerificationFresh(verifiedAt: Date | string | null | undefined, at = new Date()): boolean {
  if (!verifiedAt) return false;
  const age = at.getTime() - new Date(verifiedAt).getTime();
  return age >= 0 && age <= BED_VERIFICATION_VALIDITY_HOURS * 3_600_000;
}

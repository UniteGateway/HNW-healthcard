/**
 * Domain enums shared by the API (mirrored 1:1 in prisma/schema.prisma) and the web app.
 * Keep the string values identical to the Prisma enum members.
 */

export const OrgType = {
  HOSPITAL: 'HOSPITAL',
  DIAGNOSTIC_LAB: 'DIAGNOSTIC_LAB',
  EQUIPMENT_OWNER: 'EQUIPMENT_OWNER',
  STAFFING_AGENCY: 'STAFFING_AGENCY',
  DOCTOR_PRACTICE: 'DOCTOR_PRACTICE',
  PHARMACY: 'PHARMACY',
  SELLER: 'SELLER',
  CORPORATE: 'CORPORATE',
  BLOOD_BANK: 'BLOOD_BANK',
  SCHOOL: 'SCHOOL',
  FINANCIAL_PARTNER: 'FINANCIAL_PARTNER',
  KIOSK_OPERATOR: 'KIOSK_OPERATOR',
  HNW: 'HNW',
} as const;
export type OrgType = (typeof OrgType)[keyof typeof OrgType];

export const PlatformRole = {
  MEMBER: 'MEMBER',
  SUPPORT_AGENT: 'SUPPORT_AGENT',
  PLATFORM_ADMIN: 'PLATFORM_ADMIN',
  SUPER_ADMIN: 'SUPER_ADMIN',
} as const;
export type PlatformRole = (typeof PlatformRole)[keyof typeof PlatformRole];

export const OrgRole = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  STAFF: 'STAFF',
  VIEWER: 'VIEWER',
} as const;
export type OrgRole = (typeof OrgRole)[keyof typeof OrgRole];

export const VerificationStatus = {
  DRAFT: 'DRAFT',
  PENDING: 'PENDING',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
  SUSPENDED: 'SUSPENDED',
} as const;
export type VerificationStatus = (typeof VerificationStatus)[keyof typeof VerificationStatus];

/** The four independent business verticals of Module 29. */
export const Vertical = {
  OPERATION_THEATRE: 'OPERATION_THEATRE',
  MEDICAL_STAFFING: 'MEDICAL_STAFFING',
  HOSPITAL_BED: 'HOSPITAL_BED',
  DIAGNOSTIC_CAPACITY: 'DIAGNOSTIC_CAPACITY',
} as const;
export type Vertical = (typeof Vertical)[keyof typeof Vertical];

export const ResourceKind = {
  OT_SUITE: 'OT_SUITE',
  STAFF_PROFESSIONAL: 'STAFF_PROFESSIONAL',
  BED_POOL: 'BED_POOL',
  LAB_TEST_CAPACITY: 'LAB_TEST_CAPACITY',
  EQUIPMENT_TIME: 'EQUIPMENT_TIME',
  EQUIPMENT_RENTAL: 'EQUIPMENT_RENTAL',
} as const;
export type ResourceKind = (typeof ResourceKind)[keyof typeof ResourceKind];

export const KIND_VERTICAL: Record<ResourceKind, Vertical> = {
  OT_SUITE: 'OPERATION_THEATRE',
  STAFF_PROFESSIONAL: 'MEDICAL_STAFFING',
  BED_POOL: 'HOSPITAL_BED',
  LAB_TEST_CAPACITY: 'DIAGNOSTIC_CAPACITY',
  EQUIPMENT_TIME: 'DIAGNOSTIC_CAPACITY',
  EQUIPMENT_RENTAL: 'DIAGNOSTIC_CAPACITY',
};

/** Which organisation types may list which resource kinds. */
export const ORG_ALLOWED_KINDS: Record<OrgType, ResourceKind[]> = {
  HOSPITAL: ['OT_SUITE', 'BED_POOL', 'STAFF_PROFESSIONAL', 'LAB_TEST_CAPACITY', 'EQUIPMENT_TIME', 'EQUIPMENT_RENTAL'],
  DIAGNOSTIC_LAB: ['LAB_TEST_CAPACITY', 'EQUIPMENT_TIME'],
  EQUIPMENT_OWNER: ['EQUIPMENT_RENTAL', 'EQUIPMENT_TIME'],
  STAFFING_AGENCY: ['STAFF_PROFESSIONAL'],
  DOCTOR_PRACTICE: ['STAFF_PROFESSIONAL'],
  PHARMACY: [],
  SELLER: [],
  CORPORATE: [],
  BLOOD_BANK: [],
  SCHOOL: [],
  FINANCIAL_PARTNER: [],
  KIOSK_OPERATOR: [],
  HNW: [],
};

export const ResourceStatus = {
  DRAFT: 'DRAFT',
  PENDING_REVIEW: 'PENDING_REVIEW',
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED',
  REJECTED: 'REJECTED',
  SUSPENDED: 'SUSPENDED',
} as const;
export type ResourceStatus = (typeof ResourceStatus)[keyof typeof ResourceStatus];

export const StaffRole = {
  SURGEON: 'SURGEON',
  ANAESTHESIOLOGIST: 'ANAESTHESIOLOGIST',
  PHYSICIAN: 'PHYSICIAN',
  INTENSIVIST: 'INTENSIVIST',
  RADIOLOGIST: 'RADIOLOGIST',
  PATHOLOGIST: 'PATHOLOGIST',
  RESIDENT_DOCTOR: 'RESIDENT_DOCTOR',
  NURSE: 'NURSE',
  OT_TECHNICIAN: 'OT_TECHNICIAN',
  RADIOGRAPHER: 'RADIOGRAPHER',
  LAB_TECHNICIAN: 'LAB_TECHNICIAN',
  PHYSIOTHERAPIST: 'PHYSIOTHERAPIST',
  CAREGIVER: 'CAREGIVER',
  PHARMACIST: 'PHARMACIST',
} as const;
export type StaffRole = (typeof StaffRole)[keyof typeof StaffRole];

export const DOCTOR_ROLES: StaffRole[] = [
  'SURGEON', 'ANAESTHESIOLOGIST', 'PHYSICIAN', 'INTENSIVIST', 'RADIOLOGIST', 'PATHOLOGIST', 'RESIDENT_DOCTOR',
];
/** Roles that may be booked directly by members (home-care), subject to listing opt-in. */
export const HOME_CARE_ROLES: StaffRole[] = ['NURSE', 'PHYSIOTHERAPIST', 'CAREGIVER'];

export const BedType = {
  GENERAL_WARD: 'GENERAL_WARD',
  SEMI_PRIVATE: 'SEMI_PRIVATE',
  PRIVATE: 'PRIVATE',
  ICU: 'ICU',
  HDU: 'HDU',
  NICU: 'NICU',
  PICU: 'PICU',
  ISOLATION: 'ISOLATION',
  DAYCARE: 'DAYCARE',
} as const;
export type BedType = (typeof BedType)[keyof typeof BedType];

export const EquipmentClass = {
  IMAGING_RADIATION: 'IMAGING_RADIATION', // CT, X-ray, Cath lab — AERB licensing
  IMAGING_NON_RADIATION: 'IMAGING_NON_RADIATION', // MRI
  ULTRASOUND: 'ULTRASOUND', // PC-PNDT registration
  LAB_ANALYSER: 'LAB_ANALYSER',
  SURGICAL: 'SURGICAL',
  CRITICAL_CARE: 'CRITICAL_CARE', // ventilators, monitors
  HOME_CARE: 'HOME_CARE', // oxygen concentrators, hospital beds for home
} as const;
export type EquipmentClass = (typeof EquipmentClass)[keyof typeof EquipmentClass];

export const PricingUnit = {
  HOUR: 'HOUR',
  DAY: 'DAY',
  MONTH: 'MONTH',
  PROCEDURE: 'PROCEDURE',
} as const;
export type PricingUnit = (typeof PricingUnit)[keyof typeof PricingUnit];

export const RequesterType = {
  ORGANIZATION: 'ORGANIZATION', // B2B (e.g. hospital-to-hospital)
  MEMBER: 'MEMBER', // B2C
} as const;
export type RequesterType = (typeof RequesterType)[keyof typeof RequesterType];

export const Urgency = {
  ROUTINE: 'ROUTINE',
  URGENT: 'URGENT',
  EMERGENCY: 'EMERGENCY',
} as const;
export type Urgency = (typeof Urgency)[keyof typeof Urgency];

export const BookingStatus = {
  REQUESTED: 'REQUESTED',
  CONTRACT_PENDING: 'CONTRACT_PENDING',
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  AWAITING_ADMISSION_CONFIRMATION: 'AWAITING_ADMISSION_CONFIRMATION',
  CONFIRMED: 'CONFIRMED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  SETTLED: 'SETTLED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
} as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];

export const CredentialType = {
  CLINICAL_ESTABLISHMENT_REGISTRATION: 'CLINICAL_ESTABLISHMENT_REGISTRATION',
  NABH_ACCREDITATION: 'NABH_ACCREDITATION',
  NABL_ACCREDITATION: 'NABL_ACCREDITATION',
  FIRE_NOC: 'FIRE_NOC',
  BIOMEDICAL_WASTE_AUTHORIZATION: 'BIOMEDICAL_WASTE_AUTHORIZATION',
  AERB_LICENSE: 'AERB_LICENSE',
  PCPNDT_REGISTRATION: 'PCPNDT_REGISTRATION',
  GST_REGISTRATION: 'GST_REGISTRATION',
  BUSINESS_REGISTRATION: 'BUSINESS_REGISTRATION',
  MEDICAL_REGISTRATION: 'MEDICAL_REGISTRATION',
  NURSING_REGISTRATION: 'NURSING_REGISTRATION',
  ALLIED_HEALTH_REGISTRATION: 'ALLIED_HEALTH_REGISTRATION',
  SPECIALIST_QUALIFICATION: 'SPECIALIST_QUALIFICATION',
  PROFESSIONAL_INDEMNITY: 'PROFESSIONAL_INDEMNITY',
  CALIBRATION_CERTIFICATE: 'CALIBRATION_CERTIFICATE',
  INFECTION_CONTROL_AUDIT: 'INFECTION_CONTROL_AUDIT',
  OT_STERILITY_REPORT: 'OT_STERILITY_REPORT',
  DRUG_LICENCE_RETAIL: 'DRUG_LICENCE_RETAIL',
  PHARMACIST_REGISTRATION: 'PHARMACIST_REGISTRATION',
  FSSAI_LICENCE: 'FSSAI_LICENCE',
  BLOOD_CENTRE_LICENCE: 'BLOOD_CENTRE_LICENCE',
  SCHOOL_RECOGNITION: 'SCHOOL_RECOGNITION',
  FINANCIAL_REGULATOR_LICENCE: 'FINANCIAL_REGULATOR_LICENCE',
} as const;
export type CredentialType = (typeof CredentialType)[keyof typeof CredentialType];

export const CREDENTIAL_LABELS: Record<CredentialType, string> = {
  CLINICAL_ESTABLISHMENT_REGISTRATION: 'Clinical establishment registration / facility licence',
  NABH_ACCREDITATION: 'NABH accreditation',
  NABL_ACCREDITATION: 'NABL accreditation',
  FIRE_NOC: 'Fire safety NOC',
  BIOMEDICAL_WASTE_AUTHORIZATION: 'Bio-medical waste authorisation',
  AERB_LICENSE: 'AERB licence (radiation equipment)',
  PCPNDT_REGISTRATION: 'PC-PNDT registration (ultrasound)',
  GST_REGISTRATION: 'GST registration',
  BUSINESS_REGISTRATION: 'Business / company registration',
  MEDICAL_REGISTRATION: 'Medical council registration (NMC / State)',
  NURSING_REGISTRATION: 'Nursing council registration',
  ALLIED_HEALTH_REGISTRATION: 'Allied & healthcare professional registration',
  SPECIALIST_QUALIFICATION: 'Specialist qualification (MS / MD / DNB etc.)',
  PROFESSIONAL_INDEMNITY: 'Professional indemnity insurance',
  CALIBRATION_CERTIFICATE: 'Equipment calibration certificate',
  INFECTION_CONTROL_AUDIT: 'Infection control audit',
  OT_STERILITY_REPORT: 'OT sterility / microbiological surveillance report',
  DRUG_LICENCE_RETAIL: 'Retail drug licence (Form 20/21)',
  PHARMACIST_REGISTRATION: 'Pharmacist registration (State Pharmacy Council)',
  FSSAI_LICENCE: 'FSSAI food licence or registration',
  BLOOD_CENTRE_LICENCE: 'Blood centre licence (Drugs and Cosmetics Rules, Form 28C / 28E)',
  SCHOOL_RECOGNITION: 'School recognition or affiliation (state education department or board; UDISE+ code)',
  FINANCIAL_REGULATOR_LICENCE: 'Regulator licence or registration (RBI bank licence or NBFC certificate, IRDAI registration, or SEBI / AMFI registration)',
};

export const PaymentPurpose = { ADVANCE: 'ADVANCE', BALANCE: 'BALANCE' } as const;
export type PaymentPurpose = (typeof PaymentPurpose)[keyof typeof PaymentPurpose];

export const DisputeOutcome = {
  REFUND_FULL: 'REFUND_FULL',
  REFUND_PARTIAL: 'REFUND_PARTIAL',
  NO_REFUND: 'NO_REFUND',
} as const;
export type DisputeOutcome = (typeof DisputeOutcome)[keyof typeof DisputeOutcome];

export const VERTICAL_LABELS: Record<Vertical, string> = {
  OPERATION_THEATRE: 'Operation Theatre Hiring',
  MEDICAL_STAFFING: 'Doctor Hiring & Medical Staffing',
  HOSPITAL_BED: 'Hospital Bed Booking & Capacity',
  DIAGNOSTIC_CAPACITY: 'Diagnostic Lab, Equipment & Testing Capacity',
};

export const KIND_LABELS: Record<ResourceKind, string> = {
  OT_SUITE: 'Operation theatre',
  STAFF_PROFESSIONAL: 'Medical professional',
  BED_POOL: 'Hospital beds',
  LAB_TEST_CAPACITY: 'Lab testing capacity',
  EQUIPMENT_TIME: 'Equipment time (on-site)',
  EQUIPMENT_RENTAL: 'Equipment rental',
};

export const STATUS_LABELS: Record<BookingStatus, string> = {
  REQUESTED: 'Requested',
  CONTRACT_PENDING: 'Agreement pending',
  PAYMENT_PENDING: 'Advance payment pending',
  AWAITING_ADMISSION_CONFIRMATION: 'Awaiting hospital admission confirmation',
  CONFIRMED: 'Confirmed',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  SETTLED: 'Settled',
  REJECTED: 'Declined',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

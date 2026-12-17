import { z } from 'zod';
import { referralCodeField } from './rewards';
import {
  BedType,
  CredentialType,
  EquipmentClass,
  OrgType,
  PricingUnit,
  RequesterType,
  ResourceKind,
  StaffRole,
  Urgency,
  DisputeOutcome,
} from './enums';

const values = <T extends Record<string, string>>(o: T) => Object.values(o) as [T[keyof T], ...T[keyof T][]];

export const zOrgType = z.enum(values(OrgType));
export const zResourceKind = z.enum(values(ResourceKind));
export const zPricingUnit = z.enum(values(PricingUnit));
export const zStaffRole = z.enum(values(StaffRole));
export const zBedType = z.enum(values(BedType));
export const zEquipmentClass = z.enum(values(EquipmentClass));
export const zCredentialType = z.enum(values(CredentialType));
export const zRequesterType = z.enum(values(RequesterType));
export const zUrgency = z.enum(values(Urgency));

const indianMobile = z.string().trim().regex(/^(?:\+?91[- ]?)?[6-9]\d{9}$/, 'Enter a valid Indian mobile number');
export const zIndianMobile = indianMobile;
const pincode = z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code');
const isoDate = z.coerce.date();

/* ---------- auth ---------- */
export const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  phone: indianMobile.optional(),
  password: z
    .string()
    .min(10, 'Use at least 10 characters')
    .regex(/[A-Za-z]/, 'Include a letter')
    .regex(/\d/, 'Include a number'),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'Accept the terms and privacy notice to continue' }) }),
  marketing: z.boolean().optional(),
  /** Optional referral code from a friend's share link (single level only). */
  referralCode: z.union([referralCodeField, z.literal('')]).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

/* ---------- providers ---------- */
export const providerRegistrationSchema = z.object({
  type: z.enum(['HOSPITAL', 'DIAGNOSTIC_LAB', 'EQUIPMENT_OWNER', 'STAFFING_AGENCY', 'DOCTOR_PRACTICE', 'PHARMACY', 'SELLER', 'CORPORATE', 'BLOOD_BANK', 'SCHOOL', 'FINANCIAL_PARTNER', 'KIOSK_OPERATOR']),
  legalName: z.string().trim().min(3).max(200),
  displayName: z.string().trim().min(2).max(120),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Invalid GSTIN')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  contactEmail: z.string().trim().email(),
  contactPhone: indianMobile,
  addressLine: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  pincode,
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  description: z.string().max(2000).optional(),
});
export type ProviderRegistrationInput = z.infer<typeof providerRegistrationSchema>;

export const credentialSchema = z
  .object({
    type: zCredentialType,
    number: z.string().trim().min(3).max(80),
    issuingAuthority: z.string().trim().min(2).max(160),
    issuedAt: isoDate.optional(),
    expiresAt: isoDate.optional(),
    documentRef: z.string().max(300).optional(),
    professionalId: z.string().optional(),
    resourceId: z.string().optional(),
  })
  .refine((v) => !v.issuedAt || !v.expiresAt || v.expiresAt > v.issuedAt, {
    message: 'Expiry must be after issue date',
    path: ['expiresAt'],
  });
export type CredentialInput = z.infer<typeof credentialSchema>;

export const professionalSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  role: zStaffRole,
  specialty: z.string().trim().max(120).optional(),
  qualifications: z.string().trim().max(300).optional(),
  registrationCouncil: z.string().trim().max(160).optional(),
  registrationNumber: z.string().trim().max(60).optional(),
  yearsExperience: z.number().int().min(0).max(60).default(0),
  languages: z.array(z.string().max(40)).max(10).default([]),
  bio: z.string().max(2000).optional(),
  /** Pharmacies: the HNW account of this pharmacist (a staff member of the pharmacy). */
  accountEmail: z.string().trim().toLowerCase().email().optional().or(z.literal('').transform(() => undefined)),
});
export type ProfessionalInput = z.infer<typeof professionalSchema>;

/* ---------- resources ---------- */
export const resourceAttributesSchema = z
  .object({
    staffRole: zStaffRole.optional(),
    bedType: zBedType.optional(),
    equipmentClass: zEquipmentClass.optional(),
    equipmentModel: z.string().max(160).optional(),
    otClass: z.enum(['MAJOR', 'MINOR', 'MODULAR', 'HYBRID', 'DAYCARE']).optional(),
    laminarFlow: z.boolean().optional(),
    hasCArm: z.boolean().optional(),
    ventilatorSupported: z.boolean().optional(),
    tests: z.array(z.string().max(120)).max(200).optional(),
    turnaroundHours: z.number().int().min(1).max(720).optional(),
    homeCollection: z.boolean().optional(),
    requiresClinicalOrder: z.boolean().optional(),
  })
  .passthrough();

export const cancellationTierSchema = z.object({
  minHoursBefore: z.number().min(0).max(24 * 90),
  refundBps: z.number().int().min(0).max(10_000),
});

export const pricingPlanSchema = z.object({
  unit: zPricingUnit,
  ratePaise: z.number().int().min(0).max(1_000_000_000),
  minUnits: z.number().int().min(1).max(1000).default(1),
  procedureName: z.string().max(160).optional(),
  gstRateBps: z.number().int().min(0).max(2800).default(0),
});
export type PricingPlanInput = z.infer<typeof pricingPlanSchema>;

export const resourceBaseSchema = z.object({
    kind: zResourceKind,
    title: z.string().trim().min(3).max(160),
    description: z.string().max(4000).default(''),
    facilityId: z.string().optional(),
    professionalId: z.string().optional(),
    specialties: z.array(z.string().trim().min(2).max(80)).max(30).default([]),
    capacity: z.number().int().min(1).max(5000).default(1),
    attributes: resourceAttributesSchema.default({}),
    b2cEnabled: z.boolean().default(false),
    advanceBps: z.number().int().min(0).max(10_000).default(3000),
    cancellationTiers: z.array(cancellationTierSchema).min(1).max(6).optional(),
    pricing: z.array(pricingPlanSchema).min(1).max(8),
  });

/** Fields a provider may change after creation (kind and linked professional are fixed). */
export const resourceUpdateSchema = resourceBaseSchema.omit({ kind: true, professionalId: true, facilityId: true }).partial();

export const resourceSchema = resourceBaseSchema
  .superRefine((v, ctx) => {
    if (v.kind === 'STAFF_PROFESSIONAL') {
      if (!v.professionalId) ctx.addIssue({ code: 'custom', path: ['professionalId'], message: 'Select the professional' });
      if (v.capacity !== 1) ctx.addIssue({ code: 'custom', path: ['capacity'], message: 'A professional has capacity 1' });
    }
    if (v.kind === 'BED_POOL' && !v.attributes.bedType) {
      ctx.addIssue({ code: 'custom', path: ['attributes', 'bedType'], message: 'Select a bed category' });
    }
    if ((v.kind === 'EQUIPMENT_TIME' || v.kind === 'EQUIPMENT_RENTAL') && !v.attributes.equipmentClass) {
      ctx.addIssue({ code: 'custom', path: ['attributes', 'equipmentClass'], message: 'Select an equipment class' });
    }
    if (v.kind === 'OT_SUITE' && v.capacity !== 1) {
      ctx.addIssue({ code: 'custom', path: ['capacity'], message: 'List each theatre separately (capacity 1)' });
    }
  });
export type ResourceInput = z.infer<typeof resourceSchema>;

export const availabilityWindowSchema = z
  .object({
    startsAt: isoDate,
    endsAt: isoDate,
    capacity: z.number().int().min(0).max(5000).optional(),
    kind: z.enum(['OPEN', 'BLOCKED']).default('OPEN'),
    note: z.string().max(200).optional(),
  })
  .refine((v) => v.endsAt > v.startsAt, { message: 'End must be after start', path: ['endsAt'] });

export const recurringAvailabilitySchema = z.object({
  fromDate: isoDate,
  toDate: isoDate,
  weekdays: z.array(z.number().int().min(0).max(6)).min(1),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  /** IANA timezone used to interpret startTime/endTime. */
  timezone: z.string().default('Asia/Kolkata'),
});

export const censusUpdateSchema = z.object({
  availableUnits: z.number().int().min(0).max(5000),
  note: z.string().max(200).optional(),
});

/* ---------- search ---------- */
export const searchSchema = z.object({
  vertical: z.enum(['OPERATION_THEATRE', 'MEDICAL_STAFFING', 'HOSPITAL_BED', 'DIAGNOSTIC_CAPACITY']).optional(),
  kind: zResourceKind.optional(),
  q: z.string().max(120).optional(),
  city: z.string().max(80).optional(),
  pincode: z.string().max(6).optional(),
  specialty: z.string().max(80).optional(),
  staffRole: zStaffRole.optional(),
  bedType: zBedType.optional(),
  equipmentClass: zEquipmentClass.optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
  radiusKm: z.coerce.number().min(1).max(500).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  b2cOnly: z.coerce.boolean().optional(),
  maxRatePaise: z.coerce.number().int().optional(),
  sort: z.enum(['relevance', 'distance', 'price', 'rating']).default('relevance'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type SearchInput = z.infer<typeof searchSchema>;

/* ---------- bookings ---------- */
export const patientInfoSchema = z.object({
  patientName: z.string().trim().min(2).max(120),
  ageYears: z.number().int().min(0).max(120),
  sex: z.enum(['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED']),
  clinicalSummary: z.string().trim().min(5).max(4000),
  treatingDoctor: z.string().trim().max(160).optional(),
  contactPhone: indianMobile,
});
export type PatientInfoInput = z.infer<typeof patientInfoSchema>;

export const bookingRequestSchema = z
  .object({
    resourceId: z.string().min(1),
    pricingPlanId: z.string().min(1),
    requesterType: zRequesterType,
    requesterOrgId: z.string().optional(),
    startsAt: isoDate,
    endsAt: isoDate,
    quantity: z.number().int().min(1).max(500).default(1),
    procedureCount: z.number().int().min(1).max(500).optional(),
    urgency: zUrgency.default('ROUTINE'),
    purpose: z.string().trim().min(5).max(2000),
    patient: patientInfoSchema.optional(),
    acknowledgedNotices: z.literal(true, {
      errorMap: () => ({ message: 'Please acknowledge the availability and emergency notices' }),
    }),
  })
  .refine((v) => v.endsAt > v.startsAt, { message: 'End must be after start', path: ['endsAt'] })
  .refine((v) => v.requesterType !== 'ORGANIZATION' || !!v.requesterOrgId, {
    message: 'Select the requesting organisation',
    path: ['requesterOrgId'],
  });
export type BookingRequestInput = z.infer<typeof bookingRequestSchema>;

export const attestationSchema = z.object({
  code: z.string().min(1),
  satisfied: z.boolean(),
  reference: z.string().trim().max(500).optional(),
  note: z.string().max(1000).optional(),
});

export const decisionSchema = z.object({ reason: z.string().trim().min(3).max(1000) });
export const cancelSchema = z.object({ reason: z.string().trim().min(3).max(1000) });

export const ratingSchema = z.object({
  overall: z.number().int().min(1).max(5),
  quality: z.number().int().min(1).max(5),
  punctuality: z.number().int().min(1).max(5),
  compliance: z.number().int().min(1).max(5),
  communication: z.number().int().min(1).max(5),
  comment: z.string().max(2000).optional(),
});

export const disputeSchema = z.object({
  reason: z.enum(['SERVICE_NOT_DELIVERED', 'QUALITY', 'BILLING', 'CANCELLATION', 'COMPLIANCE', 'OTHER']),
  description: z.string().trim().min(10).max(4000),
  claimedPaise: z.number().int().min(0).optional(),
});

export const disputeResolutionSchema = z.object({
  outcome: z.enum(Object.values(DisputeOutcome) as [string, ...string[]]),
  refundPaise: z.number().int().min(0).default(0),
  resolutionNote: z.string().trim().min(5).max(4000),
});

export const reviewDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'SUSPEND']),
  note: z.string().max(1000).optional(),
});

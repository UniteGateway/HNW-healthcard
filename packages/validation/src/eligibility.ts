import type { RequesterType, ResourceKind, Urgency } from './enums';
import { HOME_CARE_ROLES } from './enums';
import type { ResourceAttributesLike } from './compliance';

export interface EligibilityInput {
  kind: ResourceKind;
  b2cEnabled: boolean;
  attributes: ResourceAttributesLike;
  requesterType: RequesterType;
  urgency?: Urgency;
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
  /** Notices that must be shown to the requester even when eligible. */
  notices: string[];
}

export const EMERGENCY_NOTICE =
  'Availability shown on HNW is indicative and is never guaranteed. In a medical emergency call 112 (or 108 for ambulance) and go to the nearest emergency department — do not wait for a booking confirmation.';

export const BED_NOTICE =
  'Bed availability is confirmed only after the hospital verifies it. Admission is subject to clinical assessment by the admitting consultant.';

/** Whether a B2C (member) or B2B (organisation) requester may book this resource. */
export function checkBookingEligibility(input: EligibilityInput): EligibilityResult {
  const reasons: string[] = [];
  const notices: string[] = [];
  const b2c = input.requesterType === 'MEMBER';

  if (input.kind === 'BED_POOL') notices.push(BED_NOTICE);
  if (input.urgency === 'EMERGENCY' || input.kind === 'BED_POOL' || input.kind === 'OT_SUITE') {
    notices.push(EMERGENCY_NOTICE);
  }

  if (b2c) {
    if (!input.b2cEnabled) reasons.push('This listing accepts requests from healthcare organisations only.');
    switch (input.kind) {
      case 'OT_SUITE':
        reasons.push('Operation theatres can only be booked by a hospital or a credentialed surgical team (B2B).');
        break;
      case 'EQUIPMENT_TIME':
        reasons.push('On-site equipment time can only be booked by healthcare organisations (B2B).');
        break;
      case 'STAFF_PROFESSIONAL':
        if (!input.attributes.staffRole || !HOME_CARE_ROLES.includes(input.attributes.staffRole)) {
          reasons.push('Doctors and clinical staff are engaged by healthcare organisations; members may book home-care nursing, physiotherapy and caregivers only.');
        }
        break;
      case 'EQUIPMENT_RENTAL':
        if (input.attributes.equipmentClass !== 'HOME_CARE') {
          reasons.push('Only home-care equipment may be rented directly by members.');
        }
        break;
      case 'BED_POOL':
      case 'LAB_TEST_CAPACITY':
        break;
    }
  }
  return { eligible: reasons.length === 0, reasons: Array.from(new Set(reasons)), notices };
}

/** Whether a listing is allowed to opt in to B2C requests at all. */
export function canEnableB2C(kind: ResourceKind, attrs: ResourceAttributesLike): boolean {
  if (kind === 'OT_SUITE' || kind === 'EQUIPMENT_TIME') return false;
  if (kind === 'STAFF_PROFESSIONAL') return !!attrs.staffRole && HOME_CARE_ROLES.includes(attrs.staffRole);
  if (kind === 'EQUIPMENT_RENTAL') return attrs.equipmentClass === 'HOME_CARE';
  return true;
}

import type { BookingStatus, ResourceKind } from './enums';

export type BookingAction =
  | 'APPROVE'
  | 'REJECT'
  | 'SIGN_CONTRACT'
  | 'PAY_ADVANCE'
  | 'CONFIRM_ADMISSION'
  | 'START'
  | 'COMPLETE'
  | 'SETTLE'
  | 'CANCEL'
  | 'EXPIRE';

/** Statuses that reserve capacity on the resource. */
export const CAPACITY_HOLDING_STATUSES: BookingStatus[] = [
  'CONTRACT_PENDING',
  'PAYMENT_PENDING',
  'AWAITING_ADMISSION_CONFIRMATION',
  'CONFIRMED',
  'IN_PROGRESS',
];

export const TERMINAL_STATUSES: BookingStatus[] = ['SETTLED', 'REJECTED', 'CANCELLED', 'EXPIRED'];

export const CANCELLABLE_STATUSES: BookingStatus[] = [
  'REQUESTED',
  'CONTRACT_PENDING',
  'PAYMENT_PENDING',
  'AWAITING_ADMISSION_CONFIRMATION',
  'CONFIRMED',
];

const TRANSITIONS: Record<BookingAction, Partial<Record<BookingStatus, BookingStatus>>> = {
  APPROVE: { REQUESTED: 'CONTRACT_PENDING' },
  REJECT: { REQUESTED: 'REJECTED' },
  SIGN_CONTRACT: { CONTRACT_PENDING: 'PAYMENT_PENDING' },
  // PAY_ADVANCE target depends on the vertical (beds need hospital confirmation) — see nextStatus().
  PAY_ADVANCE: { PAYMENT_PENDING: 'CONFIRMED' },
  CONFIRM_ADMISSION: { AWAITING_ADMISSION_CONFIRMATION: 'CONFIRMED' },
  START: { CONFIRMED: 'IN_PROGRESS' },
  COMPLETE: { IN_PROGRESS: 'COMPLETED' },
  SETTLE: { COMPLETED: 'SETTLED' },
  CANCEL: Object.fromEntries(CANCELLABLE_STATUSES.map((s) => [s, 'CANCELLED'])) as Partial<
    Record<BookingStatus, BookingStatus>
  >,
  EXPIRE: { REQUESTED: 'EXPIRED', CONTRACT_PENDING: 'EXPIRED', PAYMENT_PENDING: 'EXPIRED' },
};

export class InvalidTransitionError extends Error {
  constructor(
    public readonly from: BookingStatus,
    public readonly action: BookingAction,
  ) {
    super(`Cannot ${action.toLowerCase().replace('_', ' ')} a booking that is ${from}`);
  }
}

export function nextStatus(from: BookingStatus, action: BookingAction, kind?: ResourceKind): BookingStatus {
  const to = TRANSITIONS[action][from];
  if (!to) throw new InvalidTransitionError(from, action);
  if (action === 'PAY_ADVANCE' && kind === 'BED_POOL') return 'AWAITING_ADMISSION_CONFIRMATION';
  return to;
}

export function canTransition(from: BookingStatus, action: BookingAction): boolean {
  return !!TRANSITIONS[action][from];
}

/** Hours after which an un-actioned stage expires and releases capacity. */
export const STAGE_EXPIRY_HOURS: Partial<Record<BookingStatus, number>> = {
  REQUESTED: 48,
  CONTRACT_PENDING: 24,
  PAYMENT_PENDING: 24,
};

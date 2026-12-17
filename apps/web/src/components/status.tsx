import { Badge } from '@hnw/ui';
import { STATUS_LABELS, type BookingStatus } from '@hnw/validation';
import { humanize } from '@/lib/format';

const BOOKING_TONE: Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'gold' | 'orange'> = {
  REQUESTED: 'orange',
  CONTRACT_PENDING: 'warning',
  PAYMENT_PENDING: 'warning',
  AWAITING_ADMISSION_CONFIRMATION: 'warning',
  CONFIRMED: 'success',
  IN_PROGRESS: 'info',
  COMPLETED: 'info',
  SETTLED: 'gold',
  REJECTED: 'danger',
  CANCELLED: 'neutral',
  EXPIRED: 'neutral',
};
export function BookingStatusBadge({ status }: { status: string }) {
  return <Badge tone={BOOKING_TONE[status] ?? 'neutral'}>{STATUS_LABELS[status as BookingStatus] ?? humanize(status)}</Badge>;
}

const GENERIC: Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'info'> = {
  VERIFIED: 'success',
  ACTIVE: 'success',
  PENDING: 'warning',
  PENDING_REVIEW: 'warning',
  DRAFT: 'neutral',
  PAUSED: 'neutral',
  REJECTED: 'danger',
  SUSPENDED: 'danger',
  OPEN: 'warning',
  UNDER_REVIEW: 'info',
  RESOLVED: 'success',
  PAID: 'success',
  ON_HOLD: 'danger',
  SUCCEEDED: 'success',
  FAILED: 'danger',
  SIGNED: 'success',
};
export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={GENERIC[status] ?? 'neutral'}>{humanize(status)}</Badge>;
}

export function UrgencyBadge({ urgency }: { urgency: string }) {
  if (urgency === 'ROUTINE') return null;
  return <Badge tone={urgency === 'EMERGENCY' ? 'danger' : 'orange'}>{humanize(urgency)}</Badge>;
}

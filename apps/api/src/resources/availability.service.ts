import { Injectable } from '@nestjs/common';
import { CAPACITY_HOLDING_STATUSES } from '@hnw/validation';
import type { BookingStatus, Resource } from '@prisma/client';
import { PrismaService, Tx } from '../common/prisma.service';

export interface CapacityResult {
  covered: boolean;
  blocked: boolean;
  capacity: number;
  held: number;
  free: number;
}

/**
 * Capacity maths for a resource over an interval.
 * - The interval must be fully covered by OPEN windows and must not touch a BLOCKED window.
 * - Effective capacity is the minimum capacity across overlapping OPEN windows (conservative).
 * - Held capacity is the sum of quantities of capacity-holding bookings overlapping the interval (conservative).
 * Callers that mutate holds must first lock the resource row (lockResource) inside the same transaction.
 */
@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  async lockResource(tx: Tx, resourceId: string) {
    await tx.$queryRaw`SELECT id FROM "Resource" WHERE id = ${resourceId} FOR UPDATE`;
  }

  async capacityFor(
    resource: Pick<Resource, 'id' | 'capacity'>,
    startsAt: Date,
    endsAt: Date,
    opts: { tx?: Tx; excludeBookingId?: string } = {},
  ): Promise<CapacityResult> {
    const db = opts.tx ?? this.prisma;
    const windows = await db.availabilityWindow.findMany({
      where: { resourceId: resource.id, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
      orderBy: { startsAt: 'asc' },
    });
    const blocked = windows.some((w) => w.kind === 'BLOCKED');
    const open = windows.filter((w) => w.kind === 'OPEN');
    let cursor = startsAt.getTime();
    for (const w of open) {
      if (w.startsAt.getTime() <= cursor) cursor = Math.max(cursor, w.endsAt.getTime());
    }
    const covered = open.length > 0 && cursor >= endsAt.getTime();
    const capacity = covered && !blocked ? Math.min(...open.map((w) => w.capacity ?? resource.capacity)) : 0;
    const agg = await db.booking.aggregate({
      _sum: { quantity: true },
      where: {
        resourceId: resource.id,
        status: { in: CAPACITY_HOLDING_STATUSES as BookingStatus[] },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(opts.excludeBookingId ? { id: { not: opts.excludeBookingId } } : {}),
      },
    });
    const held = agg._sum.quantity ?? 0;
    return { covered, blocked, capacity, held, free: Math.max(0, capacity - held) };
  }

  /** Calendar view: windows with remaining capacity, for the public detail page and provider calendar. */
  async calendar(resource: Pick<Resource, 'id' | 'capacity'>, from: Date, to: Date) {
    const [windows, bookings] = await Promise.all([
      this.prisma.availabilityWindow.findMany({
        where: { resourceId: resource.id, startsAt: { lt: to }, endsAt: { gt: from } },
        orderBy: { startsAt: 'asc' },
        take: 500,
      }),
      this.prisma.booking.findMany({
        where: {
          resourceId: resource.id,
          status: { in: CAPACITY_HOLDING_STATUSES as BookingStatus[] },
          startsAt: { lt: to },
          endsAt: { gt: from },
        },
        select: { startsAt: true, endsAt: true, quantity: true },
      }),
    ]);
    return windows.map((w) => {
      const cap = w.kind === 'BLOCKED' ? 0 : (w.capacity ?? resource.capacity);
      const held = bookings
        .filter((b) => b.startsAt < w.endsAt && b.endsAt > w.startsAt)
        .reduce((s, b) => s + b.quantity, 0);
      return {
        id: w.id,
        startsAt: w.startsAt,
        endsAt: w.endsAt,
        kind: w.kind,
        note: w.note,
        capacity: cap,
        held,
        free: Math.max(0, cap - held),
      };
    });
  }
}

/** Convert a local date + HH:mm in an IANA timezone to a UTC Date. */
export function zonedTime(date: Date, hhmm: string, timeZone: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const y = date.getUTCFullYear();
  const mo = date.getUTCMonth();
  const d = date.getUTCDate();
  const guess = Date.UTC(y, mo, d, h, m);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return new Date(guess - (asUtc - guess));
}

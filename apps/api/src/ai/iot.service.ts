import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import {
  IOT_DEVICE_READINGS, IOT_READINGS_PER_HOUR, MAX_IOT_DEVICES, MEASUREMENT_LABELS, alertFor, classifyReading, formatReading, readingTimeProblem, suggestReferral,
  type IotDeviceKind, type MeasurementType, type MeasurementValues,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { decryptJson, encryptJson } from '../common/crypto';
import type { AuthUser } from '../common/auth.decorators';

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

@Injectable()
export class IotService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notify: NotificationsService) {}

  /* ------------------------------------------------------------------ devices */
  async devices(user: AuthUser) {
    const rows = await this.prisma.iotDevice.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { readings: true } } } });
    return rows.map((d) => ({ id: d.id, kind: d.kind, label: d.label, tokenHint: d.tokenHint, status: d.status, lastSeenAt: d.lastSeenAt, createdAt: d.createdAt, revokedAt: d.revokedAt, readings: d._count.readings }));
  }

  /** Connects a device. The token is returned once; HNW keeps only its hash. */
  async addDevice(user: AuthUser, input: { kind: IotDeviceKind; label: string }) {
    const active = await this.prisma.iotDevice.count({ where: { userId: user.id, status: 'ACTIVE' } });
    if (active >= MAX_IOT_DEVICES) throw new ConflictException(`You can connect up to ${MAX_IOT_DEVICES} devices. Disconnect one first.`);
    const token = `hnwdev_${randomBytes(24).toString('base64url')}`;
    const d = await this.prisma.iotDevice.create({ data: { userId: user.id, kind: input.kind, label: input.label, tokenHash: hashToken(token), tokenHint: token.slice(-4) } });
    await this.audit.log({ actorUserId: user.id, action: 'iot.device_added', entityType: 'IotDevice', entityId: d.id, metadata: { kind: input.kind } });
    return { id: d.id, kind: d.kind, label: d.label, token, tokenHint: d.tokenHint, endpoint: '/api/iot/readings' };
  }

  async revokeDevice(user: AuthUser, id: string) {
    const d = await this.prisma.iotDevice.findFirst({ where: { id, userId: user.id } });
    if (!d) throw new NotFoundException('Device not found');
    if (d.status === 'REVOKED') return { id, status: 'REVOKED' };
    await this.prisma.iotDevice.update({ where: { id }, data: { status: 'REVOKED', revokedAt: new Date() } });
    await this.audit.log({ actorUserId: user.id, action: 'iot.device_revoked', entityType: 'IotDevice', entityId: id });
    return { id, status: 'REVOKED' };
  }

  /* ------------------------------------------------------------------ readings */
  /** A device sends a reading with its token (header X-Device-Token). */
  async ingest(token: string | undefined, input: { values: MeasurementValues; takenAt?: Date }) {
    if (!token) throw new UnauthorizedException('Device token missing');
    const d = await this.prisma.iotDevice.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!d || d.status !== 'ACTIVE') throw new UnauthorizedException('Unknown or disconnected device');
    return this.store(d, input, 'DEVICE');
  }

  /** The member types a reading from a device that cannot connect. */
  async manual(user: AuthUser, input: { deviceId: string; values: MeasurementValues; takenAt?: Date }) {
    const d = await this.prisma.iotDevice.findFirst({ where: { id: input.deviceId, userId: user.id } });
    if (!d) throw new NotFoundException('Device not found');
    if (d.status !== 'ACTIVE') throw new ConflictException('This device is disconnected');
    return this.store(d, input, 'MANUAL');
  }

  private async store(d: { id: string; userId: string; kind: string; label: string }, input: { values: MeasurementValues; takenAt?: Date }, source: 'DEVICE' | 'MANUAL') {
    const allowed = IOT_DEVICE_READINGS[d.kind as IotDeviceKind] ?? [];
    if (!allowed.includes(input.values.type)) throw new BadRequestException(`A ${d.label} cannot send ${MEASUREMENT_LABELS[input.values.type].toLowerCase()} readings`);
    const now = new Date();
    const takenAt = input.takenAt ?? now;
    const problem = readingTimeProblem(takenAt, now);
    if (problem) throw new BadRequestException(problem);
    const lastHour = await this.prisma.iotReading.count({ where: { deviceId: d.id, createdAt: { gte: new Date(now.getTime() - 3_600_000) } } });
    if (lastHour >= IOT_READINGS_PER_HOUR) throw new ForbiddenException('Too many readings from this device in the last hour');
    const r = classifyReading(input.values);
    const alert = alertFor(input.values);
    const { reading, alertRow } = await this.prisma.$transaction(async (tx) => {
      const reading = await tx.iotReading.create({ data: { deviceId: d.id, userId: d.userId, type: input.values.type, valuesCipher: encryptJson(input.values), flag: r.flag, source, takenAt } });
      await tx.iotDevice.update({ where: { id: d.id }, data: { lastSeenAt: now } });
      let alertRow = null;
      if (alert) {
        // Repeated ATTENTION readings of the same type within 24 h join the open alert instead of stacking up.
        const open = alert.flag === 'ATTENTION' ? await tx.healthAlert.findFirst({ where: { userId: d.userId, type: input.values.type, level: 'ATTENTION', status: 'OPEN', createdAt: { gte: new Date(now.getTime() - 86_400_000) } } }) : null;
        alertRow = open ?? await tx.healthAlert.create({ data: { userId: d.userId, readingId: reading.id, type: input.values.type, level: alert.flag, title: `${alert.label} (${alert.text})`, advice: alert.advice } });
      }
      return { reading, alertRow };
    });
    if (alertRow && alertRow.readingId === reading.id) {
      await this.notify.notifyUsers([d.userId], alert!.flag === 'URGENT' ? 'Urgent reading from your device' : 'A reading needs your attention', `${alert!.label}. ${alert!.advice}`, '/ai/health-alert-review');
    }
    return { id: reading.id, flag: r.flag, label: r.label, advice: r.advice, reading: formatReading(input.values), takenAt, alertId: alertRow?.id ?? null };
  }

  async readings(user: AuthUser, q: { type?: string; days?: number }) {
    const days = Math.min(Math.max(q.days ?? 30, 1), 365);
    const rows = await this.prisma.iotReading.findMany({
      where: { userId: user.id, takenAt: { gte: new Date(Date.now() - days * 86_400_000) }, ...(q.type ? { type: q.type } : {}) },
      orderBy: { takenAt: 'desc' }, take: 500, include: { device: { select: { label: true, kind: true } } },
    });
    return rows.map((r) => {
      const v = decryptJson<MeasurementValues>(r.valuesCipher);
      return { id: r.id, type: r.type, values: v, text: formatReading(v), flag: r.flag, label: classifyReading(v).label, source: r.source, takenAt: r.takenAt, device: r.device };
    });
  }

  /* ------------------------------------------------------------------ alerts */
  async alerts(user: AuthUser, status?: string) {
    const rows = await this.prisma.healthAlert.findMany({ where: { userId: user.id, ...(status && status !== 'ALL' ? { status } : {}) }, orderBy: [{ status: 'desc' }, { createdAt: 'desc' }], take: 100 });
    const counts = await this.prisma.healthAlert.groupBy({ by: ['status'], where: { userId: user.id }, _count: true });
    return { counts: Object.fromEntries(counts.map((c) => [c.status, c._count])), items: rows };
  }

  async reviewAlert(user: AuthUser, id: string, input: { action: 'ACKNOWLEDGE' | 'DISMISS' | 'BOOK_DOCTOR'; note?: string }) {
    const a = await this.prisma.healthAlert.findFirst({ where: { id, userId: user.id } });
    if (!a) throw new NotFoundException('Alert not found');
    if (a.status !== 'OPEN') throw new ConflictException('This alert has already been reviewed');
    if (input.action === 'DISMISS' && a.level === 'URGENT' && !input.note) throw new BadRequestException('Please add a short note before dismissing an urgent alert');
    const status = input.action === 'DISMISS' ? 'DISMISSED' : 'ACKNOWLEDGED';
    const note = input.action === 'BOOK_DOCTOR' ? `Chose to see a doctor${input.note ? `: ${input.note}` : ''}` : input.note ?? null;
    await this.prisma.healthAlert.update({ where: { id }, data: { status, note, reviewedAt: new Date() } });
    const ref = suggestReferral([{ type: a.type as MeasurementType, flag: a.level as 'ATTENTION' | 'URGENT' }]);
    return { id, status, next: input.action === 'BOOK_DOCTOR' ? `/telemedicine/available-doctors?specialty=${ref?.specialty ?? 'general-medicine'}` : null };
  }
}

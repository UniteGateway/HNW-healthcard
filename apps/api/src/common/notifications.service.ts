import { Injectable } from '@nestjs/common';
import { NOTIFICATION_CATEGORIES, resolveNotificationPrefs, type NotificationCategory } from '@hnw/validation';
import { PrismaService, Tx } from './prisma.service';

const REQUIRED = new Set<string>(NOTIFICATION_CATEGORIES.filter((c) => c.required).map((c) => c.code));

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * In-app notification. Without a category (or with a required one: bookings, payments, security) it is always
   * delivered; optional categories respect the member's preferences.
   */
  async notifyUsers(userIds: string[], title: string, body: string, link?: string, tx?: Tx, category?: NotificationCategory) {
    const db = tx ?? this.prisma;
    let ids = Array.from(new Set(userIds.filter(Boolean)));
    if (category && !REQUIRED.has(category) && ids.length) {
      const users = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, prefs: true } });
      ids = users.filter((u) => resolveNotificationPrefs((u.prefs as { notifications?: unknown } | null)?.notifications)[category].inApp).map((u) => u.id);
    }
    // Deactivated accounts get only security notices (e.g. a password reset) until they sign in again.
    if (category !== 'SECURITY' && ids.length) {
      const off = await db.user.findMany({ where: { id: { in: ids }, deactivatedAt: { not: null } }, select: { id: true } });
      if (off.length) { const o = new Set(off.map((u) => u.id)); ids = ids.filter((i) => !o.has(i)); }
    }
    if (!ids.length) return;
    await db.notification.createMany({ data: ids.map((userId) => ({ userId, title, body, link })) });
  }

  async notifyOrg(orgId: string, title: string, body: string, link?: string, tx?: Tx) {
    const members = await (tx ?? this.prisma).orgMembership.findMany({
      where: { orgId, role: { in: ['OWNER', 'ADMIN', 'STAFF'] } },
      select: { userId: true },
    });
    await this.notifyUsers(members.map((m) => m.userId), title, body, link, tx);
  }
}

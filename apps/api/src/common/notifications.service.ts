import { Injectable } from '@nestjs/common';
import { PrismaService, Tx } from './prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async notifyUsers(userIds: string[], title: string, body: string, link?: string, tx?: Tx) {
    const ids = Array.from(new Set(userIds.filter(Boolean)));
    if (!ids.length) return;
    await (tx ?? this.prisma).notification.createMany({ data: ids.map((userId) => ({ userId, title, body, link })) });
  }

  async notifyOrg(orgId: string, title: string, body: string, link?: string, tx?: Tx) {
    const members = await (tx ?? this.prisma).orgMembership.findMany({
      where: { orgId, role: { in: ['OWNER', 'ADMIN', 'STAFF'] } },
      select: { userId: true },
    });
    await this.notifyUsers(members.map((m) => m.userId), title, body, link, tx);
  }
}

import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, randomInt } from 'crypto';
import {
  ageOn, canCardDeliveryMove, FAMILY_MAX, familyMemberProblem, replacementBlocksOldCard,
  type AddressInput, type CardDeliveryStatus, type FamilyMemberInput,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { AuthUser } from '../common/auth.decorators';
import { decryptJson, encryptJson } from '../common/crypto';
import { nextSequence } from '../common/counters';
import { newCardNumber } from '../membership/membership.service';

type Lines = { line1: string; line2?: string; landmark?: string };
const REPLACEMENTS_PER_YEAR = 3;

@Injectable()
export class FamilyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  private activeMembership(userId: string) {
    return this.prisma.membership.findFirst({ where: { userId, status: 'ACTIVE' }, include: { plan: true }, orderBy: { createdAt: 'desc' } });
  }

  /* ------------------------------ family members ------------------------------ */
  async family(user: AuthUser) {
    const [members, m] = await Promise.all([
      this.prisma.familyMember.findMany({ where: { userId: user.id, removedAt: null }, include: { cards: { where: { status: 'ACTIVE' } } }, orderBy: { createdAt: 'asc' } }),
      this.activeMembership(user.id),
    ]);
    const now = new Date();
    const familyBenefits = m ? await this.prisma.planBenefit.findMany({ where: { planId: m.planId, familyEligible: true }, select: { code: true, title: true } }) : [];
    return {
      membership: m ? { id: m.id, tier: m.plan.tier, planName: m.plan.name, familySeats: m.plan.familySeats, endsAt: m.endsAt } : null,
      seatsUsed: members.filter((x) => x.cards.length).length,
      familyBenefits,
      members: members.map((x) => ({
        id: x.id, name: x.name, relation: x.relation, dateOfBirth: x.dateOfBirth, age: ageOn(x.dateOfBirth, now), sex: x.sex, phone: x.phone, isDemo: x.isDemo, createdAt: x.createdAt,
        card: x.cards[0] ? { id: x.cards[0].id, cardNumber: x.cards[0].cardNumber, issuedAt: x.cards[0].issuedAt } : null,
      })),
    };
  }

  async addMember(user: AuthUser, input: FamilyMemberInput) {
    const problem = familyMemberProblem(input);
    if (problem) throw new BadRequestException(problem);
    const count = await this.prisma.familyMember.count({ where: { userId: user.id, removedAt: null } });
    if (count >= FAMILY_MAX) throw new ConflictException(`You can add up to ${FAMILY_MAX} family members`);
    const adult = ageOn(input.dateOfBirth) >= 18;
    const row = await this.prisma.familyMember.create({ data: { userId: user.id, name: input.name, relation: input.relation, dateOfBirth: input.dateOfBirth, sex: input.sex, phone: input.phone ?? null, consentAt: adult ? new Date() : null } });
    await this.audit.log({ actorUserId: user.id, action: 'family.added', entityType: 'FamilyMember', entityId: row.id, metadata: { relation: input.relation, adult } });
    return row;
  }

  private async ownMember(user: AuthUser, id: string) {
    const f = await this.prisma.familyMember.findUnique({ where: { id } });
    if (!f || f.userId !== user.id || f.removedAt) throw new NotFoundException('Family member not found');
    return f;
  }

  async updateMember(user: AuthUser, id: string, input: FamilyMemberInput) {
    await this.ownMember(user, id);
    const problem = familyMemberProblem(input);
    if (problem) throw new BadRequestException(problem);
    const row = await this.prisma.familyMember.update({ where: { id }, data: { name: input.name, relation: input.relation, dateOfBirth: input.dateOfBirth, sex: input.sex, phone: input.phone ?? null } });
    await this.audit.log({ actorUserId: user.id, action: 'family.updated', entityType: 'FamilyMember', entityId: id });
    return row;
  }

  async removeMember(user: AuthUser, id: string) {
    await this.ownMember(user, id);
    await this.prisma.$transaction([
      this.prisma.familyCard.updateMany({ where: { familyMemberId: id, status: 'ACTIVE' }, data: { status: 'REVOKED', revokedAt: new Date() } }),
      this.prisma.familyMember.update({ where: { id }, data: { removedAt: new Date() } }),
    ]);
    await this.audit.log({ actorUserId: user.id, action: 'family.removed', entityType: 'FamilyMember', entityId: id });
    return { ok: true };
  }

  /* ------------------------------ family cards ------------------------------ */
  async issueCard(user: AuthUser, familyMemberId: string) {
    const f = await this.ownMember(user, familyMemberId);
    return this.prisma.$transaction(async (tx) => {
      const m = await tx.membership.findFirst({ where: { userId: user.id, status: 'ACTIVE' }, include: { plan: true }, orderBy: { createdAt: 'desc' } });
      if (!m) throw new BadRequestException('You need an active membership to issue family cards');
      if (m.plan.familySeats < 1) throw new BadRequestException(`The ${m.plan.name} plan does not include family cards. Upgrade to add family members.`);
      // Serialise issuing on this membership so two requests cannot exceed the seats.
      await tx.$queryRaw`SELECT "id" FROM "Membership" WHERE "id" = ${m.id} FOR UPDATE`;
      const active = await tx.familyCard.count({ where: { membershipId: m.id, status: 'ACTIVE' } });
      if (await tx.familyCard.count({ where: { familyMemberId: f.id, status: 'ACTIVE' } })) throw new ConflictException(`${f.name} already has a card`);
      if (active >= m.plan.familySeats) throw new ConflictException(`All ${m.plan.familySeats} family cards on your plan are in use. Cancel one to issue another.`);
      const card = await tx.familyCard.create({ data: { membershipId: m.id, familyMemberId: f.id, cardNumber: newCardNumber(), verifyToken: randomBytes(24).toString('base64url') } });
      await this.audit.log({ actorUserId: user.id, action: 'family.card_issued', entityType: 'FamilyCard', entityId: card.id }, tx);
      await this.notify.notifyUsers([user.id], 'Family card issued', `${f.name} now has an HNW card under your plan.`, '/membership/family-card-management', tx, 'MEMBERSHIP');
      return { id: card.id, cardNumber: card.cardNumber };
    });
  }

  async revokeCard(user: AuthUser, cardId: string) {
    const c = await this.prisma.familyCard.findUnique({ where: { id: cardId }, include: { familyMember: true } });
    if (!c || c.familyMember.userId !== user.id) throw new NotFoundException('Card not found');
    if (c.status !== 'ACTIVE') return { ok: true };
    await this.prisma.familyCard.update({ where: { id: cardId }, data: { status: 'REVOKED', revokedAt: new Date() } });
    await this.audit.log({ actorUserId: user.id, action: 'family.card_revoked', entityType: 'FamilyCard', entityId: cardId });
    return { ok: true };
  }

  /** The QR token for a family card, for the manager to show or print. */
  async familyCard(user: AuthUser, cardId: string) {
    const c = await this.prisma.familyCard.findUnique({ where: { id: cardId }, include: { familyMember: true, membership: { include: { plan: true } } } });
    if (!c || c.familyMember.userId !== user.id) throw new NotFoundException('Card not found');
    return {
      id: c.id, status: c.status, cardNumber: c.cardNumber, verifyToken: c.status === 'ACTIVE' ? c.verifyToken : undefined, issuedAt: c.issuedAt,
      holderName: c.familyMember.name, relation: c.familyMember.relation, tier: c.membership.plan.tier, planName: c.membership.plan.name,
      endsAt: c.membership.endsAt, city: c.membership.city, primaryHolder: c.membership.holderName, isDemo: c.membership.isDemo,
    };
  }

  /* ------------------------------ addresses ------------------------------ */
  async addresses(user: AuthUser) {
    const rows = await this.prisma.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
    return rows.map((a) => ({ id: a.id, label: a.label, ...decryptJson<Lines>(a.linesCipher), city: a.city, state: a.state, pincode: a.pincode, isDefault: a.isDefault }));
  }

  async saveAddress(user: AuthUser, input: AddressInput, id?: string) {
    if (id) {
      const a = await this.prisma.address.findUnique({ where: { id } });
      if (!a || a.userId !== user.id) throw new NotFoundException('Address not found');
    } else if ((await this.prisma.address.count({ where: { userId: user.id } })) >= 10) throw new ConflictException('You can save up to 10 addresses');
    const first = (await this.prisma.address.count({ where: { userId: user.id } })) === 0;
    const makeDefault = input.isDefault || first;
    const data = { label: input.label, linesCipher: encryptJson({ line1: input.line1, line2: input.line2, landmark: input.landmark }), city: input.city, state: input.state, pincode: input.pincode };
    await this.prisma.$transaction(async (tx) => {
      if (makeDefault) await tx.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
      if (id) await tx.address.update({ where: { id }, data: { ...data, ...(makeDefault ? { isDefault: true } : {}) } });
      else await tx.address.create({ data: { ...data, userId: user.id, isDefault: makeDefault } });
      // The default address also sets the member's city, used to show benefits live in their area.
      if (makeDefault) await tx.user.update({ where: { id: user.id }, data: { city: input.city } });
    });
    return this.addresses(user);
  }

  async deleteAddress(user: AuthUser, id: string) {
    const a = await this.prisma.address.findUnique({ where: { id } });
    if (!a || a.userId !== user.id) throw new NotFoundException('Address not found');
    await this.prisma.address.delete({ where: { id } });
    if (a.isDefault) {
      const next = await this.prisma.address.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'asc' } });
      if (next) await this.prisma.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return this.addresses(user);
  }

  /* ------------------------------ printed cards ------------------------------ */
  private present(d: { id: string; code: string; kind: string; reason: string | null; status: string; addressCipher: string; city: string; pincode: string; courier: string; trackingNumber: string | null; feePaise: number; events: unknown; createdAt: Date; updatedAt: Date; isDemo: boolean }, full = true) {
    return {
      id: d.id, code: d.code, kind: d.kind, reason: d.reason, status: d.status, city: d.city, pincode: d.pincode, courier: d.courier, trackingNumber: d.trackingNumber,
      feePaise: d.feePaise, events: d.events as Array<{ status: string; at: string; note?: string }>, createdAt: d.createdAt, updatedAt: d.updatedAt, isDemo: d.isDemo,
      ...(full ? { address: decryptJson<Lines & { label: string; state: string }>(d.addressCipher) } : {}),
    };
  }

  async deliveries(user: AuthUser) {
    const rows = await this.prisma.cardDelivery.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    const m = await this.activeMembership(user.id);
    const open = rows.find((r) => !['DELIVERED', 'CANCELLED'].includes(r.status));
    const delivered = rows.some((r) => r.status === 'DELIVERED');
    const replacementsThisYear = rows.filter((r) => r.kind === 'REPLACEMENT' && r.createdAt > new Date(Date.now() - 365 * 86_400_000)).length;
    return {
      membership: m ? { id: m.id, tier: m.plan.tier, cardLast4: m.cardNumber.slice(-4), holderName: m.holderName } : null,
      canRequestFirst: !!m && !open && !rows.some((r) => r.kind === 'FIRST' && r.status !== 'CANCELLED'),
      canReplace: !!m && !open && delivered && replacementsThisYear < REPLACEMENTS_PER_YEAR,
      replacementsLeft: Math.max(0, REPLACEMENTS_PER_YEAR - replacementsThisYear),
      deliveries: rows.map((r) => this.present(r)),
    };
  }

  private async snapshot(user: AuthUser, addressId: string) {
    const a = await this.prisma.address.findUnique({ where: { id: addressId } });
    if (!a || a.userId !== user.id) throw new NotFoundException('Address not found');
    const lines = decryptJson<Lines>(a.linesCipher);
    return { cipher: encryptJson({ ...lines, label: a.label, state: a.state }), city: a.city, pincode: a.pincode };
  }

  private async createDelivery(user: AuthUser, kind: 'FIRST' | 'REPLACEMENT', addressId: string, reason?: string) {
    const snap = await this.snapshot(user, addressId);
    return this.prisma.$transaction(async (tx) => {
      const m = await tx.membership.findFirst({ where: { userId: user.id, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' } });
      if (!m) throw new BadRequestException('You need an active membership for a printed card');
      await tx.$queryRaw`SELECT "id" FROM "Membership" WHERE "id" = ${m.id} FOR UPDATE`;
      const rows = await tx.cardDelivery.findMany({ where: { membershipId: m.id } });
      if (rows.some((r) => !['DELIVERED', 'CANCELLED'].includes(r.status))) throw new ConflictException('A card is already on its way');
      if (kind === 'FIRST' && rows.some((r) => r.kind === 'FIRST' && r.status !== 'CANCELLED')) throw new ConflictException('Your first card has already been sent. Ask for a replacement instead.');
      if (kind === 'REPLACEMENT') {
        if (!rows.some((r) => r.status === 'DELIVERED')) throw new BadRequestException('Request your first card instead');
        const recent = rows.filter((r) => r.kind === 'REPLACEMENT' && r.createdAt > new Date(Date.now() - 365 * 86_400_000)).length;
        if (recent >= REPLACEMENTS_PER_YEAR) throw new ConflictException(`You can request ${REPLACEMENTS_PER_YEAR} replacements a year. Contact support.`);
      }
      const n = await nextSequence(tx, 'card-delivery');
      const now = new Date().toISOString();
      const events: Array<{ status: string; at: string; note?: string }> = [{ status: 'REQUESTED', at: now }];
      if (kind === 'REPLACEMENT' && reason && replacementBlocksOldCard(reason)) {
        // The old card's QR stops working straight away; the digital card shows the new QR.
        await tx.membership.update({ where: { id: m.id }, data: { verifyToken: randomBytes(24).toString('base64url') } });
        events.unshift({ status: 'BLOCKED', at: now, note: 'Old card blocked' });
      }
      const d = await tx.cardDelivery.create({ data: { code: `HNW-CD-${100000 + n}`, membershipId: m.id, userId: user.id, kind, reason: reason ?? null, addressCipher: snap.cipher, city: snap.city, pincode: snap.pincode, events, isDemo: m.isDemo } });
      await this.audit.log({ actorUserId: user.id, action: kind === 'FIRST' ? 'card.delivery_requested' : 'card.replacement_requested', entityType: 'CardDelivery', entityId: d.id, metadata: { reason } }, tx);
      await this.notify.notifyUsers([user.id], kind === 'FIRST' ? 'Printed card requested' : 'Replacement card requested', `${d.code}: we will let you know when it is dispatched.${reason && replacementBlocksOldCard(reason) ? ' Your old card has been blocked.' : ''}`, '/membership/physical-card-tracking', tx, 'MEMBERSHIP');
      return this.present(d);
    });
  }

  requestFirst(user: AuthUser, addressId: string) {
    return this.createDelivery(user, 'FIRST', addressId);
  }
  requestReplacement(user: AuthUser, addressId: string, reason: string) {
    return this.createDelivery(user, 'REPLACEMENT', addressId, reason);
  }

  async cancelDelivery(user: AuthUser, id: string) {
    const d = await this.prisma.cardDelivery.findUnique({ where: { id } });
    if (!d || d.userId !== user.id) throw new NotFoundException('Request not found');
    if (d.status !== 'REQUESTED') throw new ConflictException('The card has already been printed and can no longer be cancelled');
    const events = [...(d.events as object[]), { status: 'CANCELLED', at: new Date().toISOString(), note: 'Cancelled by member' }];
    await this.prisma.cardDelivery.update({ where: { id }, data: { status: 'CANCELLED', events } });
    return { ok: true };
  }

  /* ------------------------------ admin (courier desk) ------------------------------ */
  async adminDeliveries(status?: string) {
    const rows = await this.prisma.cardDelivery.findMany({ where: status ? { status } : { status: { notIn: ['DELIVERED', 'CANCELLED'] } }, include: { user: { select: { name: true } }, membership: { select: { cardNumber: true, plan: { select: { tier: true } } } } }, orderBy: { createdAt: 'asc' }, take: 200 });
    return rows.map((r) => ({ ...this.present(r, false), member: r.user.name, cardLast4: r.membership.cardNumber.slice(-4), tier: r.membership.plan.tier }));
  }

  /** Moves a delivery along. With the sandbox courier an administrator records each step. */
  async adminSetStatus(user: AuthUser, id: string, status: CardDeliveryStatus, trackingNumber?: string, note?: string) {
    const d = await this.prisma.cardDelivery.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Delivery not found');
    if (!canCardDeliveryMove(d.status as CardDeliveryStatus, status)) throw new BadRequestException(`Cannot move from ${d.status} to ${status}`);
    if (user.platformRole === 'SUPPORT_AGENT') throw new ForbiddenException('Administrators only');
    const tracking = status === 'DISPATCHED' ? trackingNumber || d.trackingNumber || `SBX${randomInt(10_000_000, 99_999_999)}` : d.trackingNumber;
    const events = [...(d.events as object[]), { status, at: new Date().toISOString(), ...(note ? { note } : {}) }];
    const row = await this.prisma.cardDelivery.update({ where: { id }, data: { status, trackingNumber: tracking, events } });
    await this.audit.log({ actorUserId: user.id, action: 'card.delivery_status', entityType: 'CardDelivery', entityId: id, metadata: { from: d.status, to: status } });
    const msg: Partial<Record<CardDeliveryStatus, string>> = { PRINTED: 'Your card has been printed.', DISPATCHED: `Your card is with the courier (tracking ${tracking}).`, DELIVERED: 'Your card has been delivered.', RETURNED: 'The courier could not deliver your card. Check your address.' };
    if (msg[status]) await this.notify.notifyUsers([d.userId], `Card ${d.code}`, msg[status]!, '/membership/physical-card-tracking', undefined, 'MEMBERSHIP');
    return this.present(row, false);
  }
}

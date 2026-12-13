/**
 * Sample family, address and printed-card data for the demo member (Modules 02–04). All marked isDemo.
 * Idempotent: does nothing if the demo member already has sample family members.
 */
import { randomBytes } from 'crypto';
import type { PrismaClient } from '@prisma/client';
import { encryptJson } from '../src/common/crypto';
import { newCardNumber } from '../src/membership/membership.service';

const DAY = 86_400_000;

export async function seedMember(prisma: PrismaClient) {
  const u = await prisma.user.findUnique({ where: { email: 'member@hnw-demo.example' } });
  if (!u) return { skipped: 'no demo member' };
  if (await prisma.familyMember.count({ where: { userId: u.id, isDemo: true } })) return { skipped: 'already seeded' };
  const m = await prisma.membership.findFirst({ where: { userId: u.id, status: 'ACTIVE' }, include: { plan: true } });

  await prisma.user.update({ where: { id: u.id }, data: { dateOfBirth: new Date('1986-08-14T00:00:00Z'), sex: 'MALE', emailVerifiedAt: u.emailVerifiedAt ?? new Date() } });
  const lines = { line1: 'Flat 304, Sample Residency, Baner Road', line2: 'Baner', landmark: 'Near Sample Park (fictional)' };
  await prisma.address.create({ data: { userId: u.id, label: 'Home', linesCipher: encryptJson(lines), city: 'Pune', state: 'Maharashtra', pincode: '411045', isDefault: true } });

  const now = Date.now();
  const spouse = await prisma.familyMember.create({ data: { userId: u.id, name: 'Priya Sharma', relation: 'SPOUSE', dateOfBirth: new Date('1989-02-03T00:00:00Z'), sex: 'FEMALE', consentAt: new Date(now - 40 * DAY), isDemo: true, createdAt: new Date(now - 40 * DAY) } });
  const child = await prisma.familyMember.create({ data: { userId: u.id, name: 'Vihaan Sharma', relation: 'CHILD', dateOfBirth: new Date('2017-11-20T00:00:00Z'), sex: 'MALE', isDemo: true, createdAt: new Date(now - 40 * DAY) } });
  await prisma.familyMember.create({ data: { userId: u.id, name: 'Kamala Sharma', relation: 'PARENT', dateOfBirth: new Date('1958-06-11T00:00:00Z'), sex: 'FEMALE', consentAt: new Date(now - 20 * DAY), isDemo: true, createdAt: new Date(now - 20 * DAY) } });

  let cards = 0;
  let delivery = false;
  if (m) {
    for (const f of [spouse, child].slice(0, m.plan.familySeats)) {
      await prisma.familyCard.create({ data: { membershipId: m.id, familyMemberId: f.id, cardNumber: newCardNumber(), verifyToken: randomBytes(24).toString('base64url'), issuedAt: new Date(now - 38 * DAY) } });
      cards++;
    }
    const at = (d: number) => new Date(now - d * DAY).toISOString();
    await prisma.cardDelivery.create({
      data: {
        code: 'HNW-CD-900001', membershipId: m.id, userId: u.id, kind: 'FIRST', status: 'DISPATCHED',
        addressCipher: encryptJson({ ...lines, label: 'Home', state: 'Maharashtra' }), city: 'Pune', pincode: '411045',
        trackingNumber: 'SBX40021187', isDemo: true, createdAt: new Date(now - 6 * DAY),
        events: [{ status: 'REQUESTED', at: at(6) }, { status: 'PRINTED', at: at(4) }, { status: 'DISPATCHED', at: at(2), note: 'Sample courier (test mode)' }],
      },
    });
    delivery = true;
  }
  return { familyMembers: 3, familyCards: cards, addresses: 1, delivery };
}

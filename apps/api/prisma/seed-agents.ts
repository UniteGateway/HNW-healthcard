/**
 * Sales partner sample data. Agents, PANs and bank details are fictional and marked "(Sample)" / isDemo.
 * Commissions are attached to existing sample membership orders only.
 */
import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { DEFAULT_AGENT_SETTINGS, agentCommission, agentPayoutSplit, maskInitials, releaseDate } from '@hnw/validation';
import { encryptJson } from '../src/common/crypto';
import { LedgerService } from '../src/finance/ledger.service';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const ACC = { EXPENSE: 'EXPENSE:SALES_PARTNER_COMMISSION', PAYABLE: 'LIABILITY:SALES_PARTNER_PAYABLE', TDS: 'LIABILITY:TDS_194H_PAYABLE', CLEARING: 'ASSET:GATEWAY_CLEARING' };

export async function seedAgents(prisma: PrismaClient) {
  if (await prisma.salesAgent.count()) return { skipped: true };
  const hash = await bcrypt.hash('HnwDemo@2026', 10);
  const ledger = new LedgerService();
  const s = DEFAULT_AGENT_SETTINGS;
  const agentUser = await prisma.user.upsert({ where: { email: `agent@${DOMAIN}` }, create: { email: `agent@${DOMAIN}`, name: 'Ms Kavita Deshmukh (Sample)', passwordHash: hash, phone: '9820470001', phoneVerifiedAt: new Date(), city: 'Pune', isDemo: true }, update: {} });
  const bizUser = await prisma.user.upsert({ where: { email: `marketing@${DOMAIN}` }, create: { email: `marketing@${DOMAIN}`, name: 'Mr Rohan Kulkarni (Sample)', passwordHash: hash, phone: '9820470002', phoneVerifiedAt: new Date(), city: 'Mumbai', isDemo: true }, update: {} });
  const admin = await prisma.user.findFirst({ where: { platformRole: 'SUPER_ADMIN' } });

  const agent = await prisma.salesAgent.create({ data: {
    userId: agentUser.id, code: 'HNWA-KD7P4M', kind: 'INDIVIDUAL', displayName: 'Kavita Deshmukh (Sample)', panLast4: '234F', panCipher: encryptJson({ pan: 'SAMPL1234F' }), city: 'Pune',
    channel: 'Housing societies and community health camps in Kothrud', status: 'ACTIVE', reviewNote: 'Sample partner approved', reviewedAt: new Date(Date.now() - 60 * DAY), reviewedById: admin?.id,
    payoutCipher: encryptJson({ method: 'UPI', upiId: 'kavita.sample@okbank', holderName: 'Kavita Deshmukh' }), payoutHint: 'UPI ka•••@okbank', codeAcceptedAt: new Date(Date.now() - 62 * DAY), isDemo: true,
  } });
  await prisma.salesAgent.create({ data: {
    userId: bizUser.id, code: 'HNWA-RK3W9T', kind: 'BUSINESS', displayName: 'Rohan Kulkarni (Sample)', businessName: 'CareReach Marketing LLP (Sample)', gstin: '27ABCDE1234F1Z5',
    panLast4: '234F', panCipher: encryptJson({ pan: 'ABCDE1234F' }), city: 'Mumbai', channel: 'Corporate wellness fairs and clinic tie-ups', status: 'PENDING', codeAcceptedAt: new Date(Date.now() - 2 * DAY), isDemo: true,
  } });

  // Attribute a handful of existing sample orders (never the agent's own) at different ages.
  const orders = await prisma.membershipOrder.findMany({ where: { status: 'SUCCEEDED', paidAt: { not: null }, userId: { not: agentUser.id }, user: { isDemo: true } }, include: { plan: true, membership: { select: { holderName: true } } }, orderBy: { paidAt: 'desc' }, take: 7 });
  const ages = [2, 6, 11, 20, 28, 40, 55];
  const paidRows: string[] = [];
  for (let i = 0; i < orders.length; i++) {
    const o = orders[i]!;
    const paidAt = new Date(Date.now() - ages[i]! * DAY);
    const rate = s.ratesBps[o.plan.tier] ?? 0;
    const amount = agentCommission(o.basePaise, rate);
    if (!amount) continue;
    await prisma.membershipOrder.update({ where: { id: o.id }, data: { agentId: agent.id } });
    const release = releaseDate(paidAt, s.holdDays);
    const status = release > new Date() ? 'HELD' : ages[i]! >= 40 ? 'PAID' : 'APPROVED';
    const c = await prisma.agentCommission.create({ data: { agentId: agent.id, orderId: o.id, orderCode: o.code, orderKind: o.kind, tier: o.plan.tier, buyerInitials: maskInitials(o.membership.holderName), basePaise: o.basePaise, rateBps: rate, amountPaise: amount, status, releaseAt: release, isDemo: true, createdAt: paidAt } });
    if (status !== 'HELD') await prisma.$transaction((tx) => ledger.post(tx, { kind: 'AGENT_COMMISSION', memo: `${o.code} commission to ${agent.code} (sample)`, entries: [{ account: ACC.EXPENSE, debitPaise: amount }, { account: ACC.PAYABLE, creditPaise: amount }] }));
    if (status === 'PAID') paidRows.push(c.id);
  }
  if (paidRows.length && admin) {
    const rows = await prisma.agentCommission.findMany({ where: { id: { in: paidRows } } });
    const split = agentPayoutSplit(rows.reduce((t, r) => t + r.amountPaise, 0), s.tdsBps);
    const p = await prisma.agentPayout.create({ data: { code: 'HNW-AP-00001', agentId: agent.id, ...split, method: 'UPI', reference: 'TEST-SAMPLE01', createdById: admin.id, isDemo: true, createdAt: new Date(Date.now() - 20 * DAY) } });
    await prisma.agentCommission.updateMany({ where: { id: { in: paidRows } }, data: { payoutId: p.id } });
    await prisma.$transaction((tx) => ledger.post(tx, { kind: 'AGENT_PAYOUT', memo: 'HNW-AP-00001 payout to HNWA-KD7P4M (sample)', entries: [{ account: ACC.PAYABLE, debitPaise: split.grossPaise }, { account: ACC.TDS, creditPaise: split.tdsPaise }, { account: ACC.CLEARING, creditPaise: split.netPaise }] }));
    await prisma.counter.upsert({ where: { key: 'agent-payout' }, create: { key: 'agent-payout', value: 1 }, update: {} }).catch(() => undefined);
  }
  return { agents: 2, commissions: orders.length };
}

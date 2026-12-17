/**
 * Referral & cashback sample data (Module 11): three running sample campaigns and one draft, the demo
 * member's referral code with four sample referrals, rewards at each stage, a paid withdrawal and an
 * open dispute, and one held referral for the admin queue. Every row is marked sample. Idempotent.
 */
import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { encryptJson, sha256 } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const TERMS = (extra: string) =>
  `Sample campaign for demonstration only; no real money is paid. ${extra} Rewards come from HNW's own campaign budget, never from the money your friends pay, and you are only rewarded for people you refer directly — never for people they refer. Joining is free. Rewards are held until refunds or returns are no longer possible and are reversed if a purchase is refunded. When the budget shown on this page runs out, the campaign stops. Rewards can be withdrawn to your own bank account or UPI ID; they can't be spent or transferred. HNW may hold or reject rewards that break these terms, such as self-referrals or duplicate accounts.`;

export async function seedRewards(prisma: PrismaClient) {
  if (await prisma.rewardCampaign.findUnique({ where: { code: 'HNW-RC-S0001' } })) return { skipped: true };
  const now = Date.now();
  const d = (n: number) => new Date(now + n * DAY);
  const member = await prisma.user.findUnique({ where: { email: `member@${DOMAIN}` } });
  if (!member) return { skipped: true, reason: 'demo member missing' };

  const referral = await prisma.rewardCampaign.create({ data: {
    code: 'HNW-RC-S0001', name: 'Refer a friend (sample)', kind: 'REFERRAL_BONUS', status: 'ACTIVE', summary: 'Earn ₹200 when a friend you invite buys any paid HNW membership. Your friend gets ₹100 too.',
    termsText: TERMS('You earn ₹200 for each friend who signs up with your code and buys a paid membership, up to ₹2,000 per member. Your friend earns ₹100.'),
    startsAt: d(-60), endsAt: d(120), budgetPaise: 5_00_000_00, perMemberCapPaise: 2_000_00, referrerBonusPaise: 200_00, refereeBonusPaise: 100_00, holdDays: 14, isDemo: true, launchedAt: d(-60),
  } });
  const cashback = await prisma.rewardCampaign.create({ data: {
    code: 'HNW-RC-S0002', name: '5% back on organic staples (sample)', kind: 'CASHBACK', status: 'ACTIVE', summary: '5% cashback on delivered HNWmart orders of organic staples, up to ₹500 per member.',
    termsText: TERMS('Applies to Organic staples items in HNWmart orders placed during the campaign, on the price you paid after coupons, excluding delivery. Paid after the return window closes.'),
    startsAt: d(-30), endsAt: d(60), budgetPaise: 1_00_000_00, perMemberCapPaise: 500_00, cashbackBps: 500, holdDays: 14, category: 'Organic staples', isDemo: true, launchedAt: d(-30),
  } });
  const unlock = await prisma.rewardCampaign.create({ data: {
    code: 'HNW-RC-S0003', name: '100% back when 3 friends join (sample)', kind: 'REFERRAL_UNLOCK', status: 'ACTIVE', summary: 'Join, shop on HNWmart, and get up to ₹1,000 back if 3 friends buy a paid membership within 30 days.',
    termsText: TERMS('After you join, HNWmart orders you place in the next 30 days earn 100% cashback, up to ₹1,000 in total, but only if 3 friends you refer buy a paid membership in those 30 days. If fewer than 3 do, no cashback is paid. Your ₹1,000 is reserved from the budget when you join, so it can’t run out on you.'),
    startsAt: d(-10), endsAt: d(80), budgetPaise: 50_000_00, perMemberCapPaise: 1_000_00, cashbackBps: 10_000, requiredReferrals: 3, windowDays: 30, holdDays: 14, isDemo: true, launchedAt: d(-10),
  } });
  await prisma.rewardCampaign.create({ data: {
    code: 'HNW-RC-S0004', name: 'Festive fitness cashback (draft sample)', kind: 'CASHBACK', status: 'DRAFT', summary: '10% back on fitness store orders during the festive season, up to ₹300.',
    termsText: TERMS('Applies to Fitness store items. Draft: not launched.'), startsAt: d(30), endsAt: d(60), budgetPaise: 2_00_000_00, perMemberCapPaise: 300_00, cashbackBps: 1000, holdDays: 14, category: 'Fitness equipment', isDemo: true,
  } });

  await prisma.user.update({ where: { id: member.id }, data: { referralCode: 'HNWAARAV' } });
  const silver = await prisma.membershipPlan.findUnique({ where: { tier: 'SILVER' } });
  const friends = await prisma.user.findMany({ where: { email: { in: [1, 2, 3, 4].map((i) => `member${i}@${DOMAIN}`) } }, orderBy: { email: 'asc' } });
  let committed = 0;
  const ledger = (kind: string, memo: string, amt: number, dr: string, cr: string) => prisma.ledgerTransaction.create({ data: { kind, memo, entries: { create: [{ account: dr, debitPaise: amt }, { account: cr, creditPaise: amt }] } } });

  for (const [i, f] of friends.entries()) {
    const qualified = i < 2;
    let orderId: string | null = null;
    if (qualified && silver) {
      const start = d(i === 0 ? -25 : -5);
      const end = new Date(start.getTime() + 365 * DAY);
      const m = await prisma.membership.create({ data: { cardNumber: `60750000000002${i}${i}`, verifyToken: randomBytes(24).toString('base64url'), userId: f.id, planId: silver.id, status: 'ACTIVE', holderName: f.name, city: 'Pune', activatedAt: start, startsAt: start, endsAt: end, isDemo: true } });
      const gst = Math.round(silver.pricePaise * 0.18);
      const o = await prisma.membershipOrder.create({ data: { code: `HNW-MO-SAMPLE-R${i + 1}`, membershipId: m.id, userId: f.id, planId: silver.id, kind: 'NEW', basePaise: silver.pricePaise, gstRateBps: 1800, gstPaise: gst, totalPaise: silver.pricePaise + gst, status: 'SUCCEEDED', gateway: 'sandbox', gatewayRef: `sbx_sample_ref_${i}`, idempotencyKey: `seed-referral-${i}`, paidAt: start } });
      await prisma.ledgerTransaction.create({ data: { kind: 'MEMBERSHIP_FEE', memo: `${o.code} Silver (new, sample)`, entries: { create: [{ account: 'ASSET:GATEWAY_CLEARING', debitPaise: o.totalPaise }, { account: 'REVENUE:MEMBERSHIP_FEES', creditPaise: silver.pricePaise }, { account: 'LIABILITY:GST_OUTPUT_ON_MEMBERSHIP', creditPaise: gst }] } } });
      orderId = o.id;
    }
    const joined = d(-(28 - i * 7));
    const ref = await prisma.rewardReferral.create({ data: { code: 'HNWAARAV', referrerId: member.id, refereeId: f.id, status: qualified ? 'QUALIFIED' : 'JOINED', membershipOrderId: orderId, qualifiedAt: qualified ? d(i === 0 ? -25 : -5) : null, createdAt: joined, isDemo: true } });
    if (!qualified) continue;
    const released = i === 0;
    const qAt = d(i === 0 ? -25 : -5);
    const releaseAt = new Date(qAt.getTime() + 14 * DAY);
    for (const [who, kind, amt, desc] of [[member.id, 'REFERRAL_BONUS', 200_00, `${f.name.split(' ')[0]} ${f.name.split(' ')[1]?.[0] ?? ''}. bought a membership`], [f.id, 'WELCOME_BONUS', 100_00, 'Welcome bonus for joining with a friend’s code']] as const) {
      await prisma.rewardEntry.create({ data: { code: `HNW-RW-S${i}${kind === 'REFERRAL_BONUS' ? 'A' : 'B'}`, userId: who, campaignId: referral.id, kind, status: released ? 'AVAILABLE' : 'PENDING', amountPaise: amt, sourceKey: `ref:${referral.id}:${ref.id}:${kind === 'REFERRAL_BONUS' ? 'referrer' : 'referee'}`, description: desc, referralId: ref.id, releaseAt, releasedAt: released ? releaseAt : null, createdAt: qAt, isDemo: true, calculation: { rule: '₹200 for each friend who buys a paid membership, and ₹100 for your friend — up to ₹2,000', formulaPaise: amt, grantedPaise: amt, limitedBy: 'NONE', memberCapPaise: 2_000_00 } } });
      committed += amt;
      if (released) await ledger('REWARD_RELEASED', `HNW-RW-S${i} referral reward (sample)`, amt, 'EXPENSE:REWARDS_CASHBACK', 'LIABILITY:MEMBER_REWARDS_PAYABLE');
    }
  }
  await prisma.rewardCampaign.update({ where: { id: referral.id }, data: { committedPaise: committed } });

  // A sample bonus from an earlier, ended campaign, already withdrawn, so history and payout details aren't empty.
  const past = await prisma.rewardCampaign.create({ data: {
    code: 'HNW-RC-S0000', name: 'Launch week referral bonus (ended sample)', kind: 'REFERRAL_BONUS', status: 'ENDED', summary: '₹300 for each friend who bought a membership in launch week.',
    termsText: TERMS('Ended.'), startsAt: d(-120), endsAt: d(-90), budgetPaise: 1_00_000_00, perMemberCapPaise: 1_500_00, referrerBonusPaise: 300_00, holdDays: 14, isDemo: true, launchedAt: d(-120), endedAt: d(-90), committedPaise: 300_00,
  } });
  await prisma.rewardEntry.create({ data: { code: 'HNW-RW-S9A', userId: member.id, campaignId: past.id, kind: 'ADJUSTMENT', status: 'AVAILABLE', amountPaise: 300_00, description: 'Launch week bonus carried over (sample)', releasedAt: d(-80), createdAt: d(-95), isDemo: true, calculation: { note: 'Sample opening balance' } } });
  await ledger('REWARD_RELEASED', 'HNW-RW-S9A launch bonus (sample)', 300_00, 'EXPENSE:REWARDS_CASHBACK', 'LIABILITY:MEMBER_REWARDS_PAYABLE');
  const dest = { method: 'UPI', upiId: 'aarav.sample@okhdfc', holderName: member.name, amountPaise: 300_00 };
  await prisma.rewardPayout.create({ data: { code: 'HNW-WD-S0001', userId: member.id, amountPaise: 300_00, method: 'UPI', detailsCipher: encryptJson(dest), maskedTo: 'UPI aa•••@okhdfc', accountHash: sha256('UPI:aarav.sample@okhdfc'), status: 'PAID', gateway: 'sandbox', gatewayRef: 'sbx_payout_sample', decidedAt: d(-70), createdAt: d(-72), isDemo: true } });
  await ledger('REWARD_PAYOUT', 'HNW-WD-S0001 reward withdrawal (sample)', 300_00, 'LIABILITY:MEMBER_REWARDS_PAYABLE', 'ASSET:GATEWAY_CLEARING');
  await prisma.rewardDispute.create({ data: { code: 'HNW-RD-S0001', userId: member.id, topic: 'MISSING_REFERRAL', reference: 'member3', details: 'My colleague says she used my code last week but she isn’t showing as qualified yet. (Sample dispute)', isDemo: true, createdAt: d(-1) } });

  // A held referral for the admin queue: one code with a burst of sign-ups.
  const burstRef = await prisma.user.findUnique({ where: { email: `member10@${DOMAIN}` } });
  const burstFriend = await prisma.user.findUnique({ where: { email: `member11@${DOMAIN}` } });
  if (burstRef && burstFriend) {
    await prisma.user.update({ where: { id: burstRef.id }, data: { referralCode: 'HNWBVRST' } });
    await prisma.rewardReferral.create({ data: { code: 'HNWBVRST', referrerId: burstRef.id, refereeId: burstFriend.id, status: 'HELD', reason: 'More than 10 sign-ups on this code in 24 hours — held for a check (sample)', createdAt: d(-1), isDemo: true } });
  }
  void cashback; void unlock;
  return { campaigns: 5, referrals: friends.length + 1, disputes: 1 };
}

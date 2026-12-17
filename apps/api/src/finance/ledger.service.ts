import { Injectable } from '@nestjs/common';
import type { Tx } from '../common/prisma.service';

/** Chart of accounts used by the marketplace. */
export const ACCOUNTS = {
  GATEWAY_CLEARING: 'ASSET:GATEWAY_CLEARING', // funds at the payment aggregator
  CUSTOMER_FUNDS_HELD: 'LIABILITY:CUSTOMER_FUNDS_HELD', // collected, service not yet settled
  PROVIDER_PAYABLE: 'LIABILITY:PROVIDER_PAYABLE',
  GST_OUTPUT: 'LIABILITY:GST_OUTPUT_ON_COMMISSION',
  COMMISSION_REVENUE: 'REVENUE:PLATFORM_COMMISSION',
  GST_TCS_PAYABLE: 'LIABILITY:GST_TCS_PAYABLE', // tax collected at source from sellers (GST s.52)
  TDS_PAYABLE: 'LIABILITY:TDS_194O_PAYABLE', // income-tax TDS on sellers (s.194-O)
  PROMOTION_EXPENSE: 'EXPENSE:PLATFORM_PROMOTIONS', // HNW-funded coupons
  REWARD_EXPENSE: 'EXPENSE:REWARDS_CASHBACK', // referral bonuses and cashback, funded by campaign budgets
  REWARDS_PAYABLE: 'LIABILITY:MEMBER_REWARDS_PAYABLE', // released rewards owed to members until withdrawn
} as const;

export interface EntryInput {
  account: string;
  orgId?: string | null;
  debitPaise?: number;
  creditPaise?: number;
}

export class UnbalancedLedgerError extends Error {}

@Injectable()
export class LedgerService {
  /** Posts a balanced double-entry transaction. Throws if debits ≠ credits or any amount is negative. */
  async post(tx: Tx, args: { bookingId?: string; kind: string; memo: string; entries: EntryInput[] }) {
    const entries = args.entries.filter((e) => (e.debitPaise ?? 0) !== 0 || (e.creditPaise ?? 0) !== 0);
    let dr = 0;
    let cr = 0;
    for (const e of entries) {
      const d = e.debitPaise ?? 0;
      const c = e.creditPaise ?? 0;
      if (d < 0 || c < 0 || !Number.isInteger(d) || !Number.isInteger(c)) throw new UnbalancedLedgerError('Ledger amounts must be non-negative integers');
      dr += d;
      cr += c;
    }
    if (dr !== cr) throw new UnbalancedLedgerError(`Unbalanced ledger transaction: debit ${dr} ≠ credit ${cr}`);
    if (!entries.length) return null;
    return tx.ledgerTransaction.create({
      data: {
        bookingId: args.bookingId,
        kind: args.kind,
        memo: args.memo,
        entries: {
          create: entries.map((e) => ({ account: e.account, orgId: e.orgId ?? null, debitPaise: e.debitPaise ?? 0, creditPaise: e.creditPaise ?? 0 })),
        },
      },
    });
  }
}

import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PLATFORM_FEE_GST_BPS } from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.decorators';
import { isSupport, requireOrgRole } from '../common/access';
import { NotificationsService } from '../common/notifications.service';
import { ACCOUNTS, LedgerService } from './ledger.service';
import { InvoiceService } from './invoice.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from './payment-gateway';

export const bookingFinanceInclude = {
  resource: true,
  providerOrg: true,
  requesterOrg: true,
  requesterUser: true,
} as const;

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    readonly invoices: InvoiceService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    @Inject(PAYMENT_GATEWAY) readonly gateway: PaymentGateway,
  ) {}

  async lockBooking(tx: Tx, bookingId: string) {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
    return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingFinanceInclude });
  }

  /** Records a successful collection: ledger + receipt. Caller holds the booking lock. */
  async recordCollection(tx: Tx, bookingId: string, amountPaise: number, label: string) {
    const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingFinanceInclude });
    await this.ledger.post(tx, {
      bookingId,
      kind: 'COLLECTION',
      memo: `${label} for ${b.code}`,
      entries: [
        { account: ACCOUNTS.GATEWAY_CLEARING, debitPaise: amountPaise },
        { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: b.providerOrgId, creditPaise: amountPaise },
      ],
    });
    return this.invoices.receipt(tx, b, amountPaise, label);
  }

  /** Refunds collected money (cancellation or dispute). Caller holds the booking lock. */
  async refund(tx: Tx, bookingId: string, amountPaise: number, reason: string, source: 'CANCELLATION' | 'DISPUTE') {
    if (amountPaise <= 0) return null;
    const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingFinanceInclude });
    const refundable = b.paidPaise - b.refundedPaise;
    if (amountPaise > refundable) throw new BadRequestException(`Refund exceeds refundable balance (${refundable} paise)`);
    const r = await this.gateway.refund(b.id, amountPaise, `refund:${b.id}:${source}:${b.refundedPaise}`);
    const refund = await tx.refund.create({ data: { bookingId, amountPaise, reason, source, gatewayRef: r.gatewayRef, status: r.status } });
    await tx.booking.update({ where: { id: bookingId }, data: { refundedPaise: { increment: amountPaise } } });
    await this.ledger.post(tx, {
      bookingId,
      kind: 'REFUND',
      memo: `Refund for ${b.code}: ${reason}`,
      entries: [
        { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: b.providerOrgId, debitPaise: amountPaise },
        { account: ACCOUNTS.GATEWAY_CLEARING, creditPaise: amountPaise },
      ],
    });
    await this.invoices.creditNote(tx, b, amountPaise, reason);
    return refund;
  }

  /**
   * Settles a booking to the provider: commission + GST on commission are retained, the net is paid out.
   * Allowed for fully-paid completed bookings, or cancelled bookings with a retained cancellation fee,
   * and never while a dispute is open.
   */
  async settle(actor: AuthUser, bookingId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const b = await this.lockBooking(tx, bookingId);
      const existing = await tx.settlement.findUnique({ where: { bookingId } });
      if (existing) throw new ConflictException('Booking already settled');
      const openDispute = await tx.dispute.count({ where: { bookingId, status: { not: 'RESOLVED' } } });
      if (openDispute) throw new ConflictException('Resolve open disputes before settlement');
      const gross = b.paidPaise - b.refundedPaise;
      if (b.status === 'COMPLETED') {
        if (b.paidPaise < b.totalPaise) throw new ConflictException('Balance payment is outstanding');
      } else if (b.status !== 'CANCELLED' || gross <= 0) {
        throw new ConflictException(`Booking in status ${b.status} cannot be settled`);
      }
      const commission = Math.round((gross * b.providerOrg.platformFeeBps) / 10_000);
      const commissionGst = Math.round((commission * PLATFORM_FEE_GST_BPS) / 10_000);
      const net = gross - commission - commissionGst;
      await this.ledger.post(tx, {
        bookingId,
        kind: 'SETTLEMENT',
        memo: `Settlement for ${b.code}`,
        entries: [
          { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: b.providerOrgId, debitPaise: gross },
          { account: ACCOUNTS.PROVIDER_PAYABLE, orgId: b.providerOrgId, creditPaise: net },
          { account: ACCOUNTS.COMMISSION_REVENUE, creditPaise: commission },
          { account: ACCOUNTS.GST_OUTPUT, creditPaise: commissionGst },
        ],
      });
      if (commission > 0) await this.invoices.commissionInvoice(tx, b, commission, commissionGst);
      const payout = await this.gateway.payout(b.providerOrgId, net, `payout:${bookingId}`);
      await this.ledger.post(tx, {
        bookingId,
        kind: 'PAYOUT',
        memo: `Payout to ${b.providerOrg.displayName} for ${b.code}`,
        entries: [
          { account: ACCOUNTS.PROVIDER_PAYABLE, orgId: b.providerOrgId, debitPaise: net },
          { account: ACCOUNTS.GATEWAY_CLEARING, creditPaise: net },
        ],
      });
      const settlement = await tx.settlement.create({
        data: {
          bookingId,
          providerOrgId: b.providerOrgId,
          grossPaise: gross,
          commissionPaise: commission,
          commissionGstPaise: commissionGst,
          netPaise: net,
          status: 'PAID',
          payoutRef: payout.gatewayRef,
          paidAt: new Date(),
        },
      });
      if (b.status === 'COMPLETED') {
        await tx.booking.update({ where: { id: bookingId }, data: { status: 'SETTLED', statusChangedAt: new Date() } });
        await tx.bookingEvent.create({ data: { bookingId, action: 'SETTLE', fromStatus: 'COMPLETED', toStatus: 'SETTLED', actorUserId: actor.id } });
      } else {
        await tx.bookingEvent.create({ data: { bookingId, action: 'SETTLE_CANCELLATION_FEE', actorUserId: actor.id } });
      }
      await this.audit.log({ actorUserId: actor.id, action: 'settlement.paid', entityType: 'Booking', entityId: bookingId, orgId: b.providerOrgId, metadata: { gross, commission, net } }, tx);
      await this.notify.notifyOrg(b.providerOrgId, 'Settlement paid', `${b.code}: net payout recorded.`, `/partner/${b.providerOrgId}/finance`, tx);
      return settlement;
    });
    return result;
  }

  async invoice(user: AuthUser, id: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, include: { lines: true, booking: true } });
    if (!inv) throw new NotFoundException('Invoice not found');
    const b = inv.booking;
    const allowed =
      isSupport(user) ||
      b.requesterUserId === user.id ||
      user.memberships.some((m) => m.orgId === b.providerOrgId || m.orgId === b.requesterOrgId);
    if (!allowed) throw new NotFoundException('Invoice not found');
    // Commission invoices are between HNW and the provider only.
    if (inv.kind === 'COMMISSION_INVOICE' && !isSupport(user) && !user.memberships.some((m) => m.orgId === b.providerOrgId)) {
      throw new NotFoundException('Invoice not found');
    }
    return inv;
  }

  async orgFinance(user: AuthUser, orgId: string) {
    requireOrgRole(user, orgId, 'ADMIN', { adminRead: true });
    const [settlements, invoices, receivable, payable] = await Promise.all([
      this.prisma.settlement.findMany({ where: { providerOrgId: orgId }, include: { booking: { select: { code: true, resource: { select: { title: true } } } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.prisma.invoice.findMany({
        where: { OR: [{ booking: { providerOrgId: orgId } }, { booking: { requesterOrgId: orgId }, kind: { not: 'COMMISSION_INVOICE' } }] },
        select: { id: true, number: true, kind: true, totalPaise: true, issuedAt: true, billedToName: true, issuerName: true, booking: { select: { code: true, providerOrgId: true } } },
        orderBy: { issuedAt: 'desc' },
        take: 100,
      }),
      this.prisma.ledgerEntry.aggregate({ where: { orgId, account: ACCOUNTS.CUSTOMER_FUNDS_HELD }, _sum: { creditPaise: true, debitPaise: true } }),
      this.prisma.booking.aggregate({ where: { requesterOrgId: orgId, status: 'COMPLETED' }, _sum: { totalPaise: true, paidPaise: true } }),
    ]);
    return {
      settlements,
      invoices,
      fundsHeldPaise: (receivable._sum.creditPaise ?? 0) - (receivable._sum.debitPaise ?? 0),
      paidOutPaise: settlements.filter((s) => s.status === 'PAID').reduce((s, x) => s + x.netPaise, 0),
      outstandingPayablePaise: (payable._sum.totalPaise ?? 0) - (payable._sum.paidPaise ?? 0),
    };
  }

  /** Trial balance: per-account totals. Debits must equal credits across the ledger. */
  async trialBalance() {
    const rows = await this.prisma.ledgerEntry.groupBy({ by: ['account'], _sum: { debitPaise: true, creditPaise: true } });
    const accounts = rows.map((r) => ({ account: r.account, debitPaise: r._sum.debitPaise ?? 0, creditPaise: r._sum.creditPaise ?? 0 }));
    const totals = accounts.reduce((s, a) => ({ debit: s.debit + a.debitPaise, credit: s.credit + a.creditPaise }), { debit: 0, credit: 0 });
    return { accounts, totals, balanced: totals.debit === totals.credit };
  }
}

import { Injectable } from '@nestjs/common';
import { PLATFORM_FEE_GST_BPS, UNIT_LABELS, type Quote } from '@hnw/validation';
import type { Booking, InvoiceKind, Organization, Resource, User } from '@prisma/client';
import type { Tx } from '../common/prisma.service';
import { financialYear, nextSequence } from '../common/counters';

type BookingCtx = Booking & {
  resource: Resource;
  providerOrg: Organization;
  requesterOrg: Organization | null;
  requesterUser: User;
};

const PREFIX: Record<InvoiceKind, string> = {
  RECEIPT: 'RCPT',
  TAX_INVOICE: 'INV',
  COMMISSION_INVOICE: 'COMM',
  CREDIT_NOTE: 'CN',
};

/** HSN/SAC: 9993 human health services; 997319 leasing of medical equipment; 998599 support services (commission). */
const sacFor = (kind: Resource['kind']) => (kind === 'EQUIPMENT_RENTAL' ? '997319' : '9993');

@Injectable()
export class InvoiceService {
  private async number(tx: Tx, kind: InvoiceKind) {
    const fy = financialYear();
    const n = await nextSequence(tx, `invoice:${kind}:${fy}`);
    return `HNW/${PREFIX[kind]}/${fy}/${String(n).padStart(6, '0')}`;
  }

  private billedTo(b: BookingCtx) {
    return b.requesterOrg
      ? { billedToName: b.requesterOrg.legalName, billedToGstin: b.requesterOrg.gstin }
      : { billedToName: b.requesterUser.name, billedToGstin: null };
  }

  async receipt(tx: Tx, b: BookingCtx, amountPaise: number, label: string) {
    return tx.invoice.create({
      data: {
        number: await this.number(tx, 'RECEIPT'),
        kind: 'RECEIPT',
        bookingId: b.id,
        issuerName: `${b.providerOrg.legalName} (collected via HNW)`,
        issuerGstin: b.providerOrg.gstin,
        ...this.billedTo(b),
        placeOfSupply: (b.requesterOrg ?? b.providerOrg).state,
        subtotalPaise: amountPaise,
        totalPaise: amountPaise,
        notes: `${label} received against booking ${b.code}. Adjusted in the final tax invoice.`,
        lines: { create: [{ description: `${label} — ${b.resource.title}`, quantity: 1, unitPaise: amountPaise, amountPaise }] },
      },
    });
  }

  async taxInvoice(tx: Tx, b: BookingCtx) {
    const q = b.quote as unknown as Quote;
    return tx.invoice.create({
      data: {
        number: await this.number(tx, 'TAX_INVOICE'),
        kind: 'TAX_INVOICE',
        bookingId: b.id,
        issuerName: b.providerOrg.legalName,
        issuerGstin: b.providerOrg.gstin,
        ...this.billedTo(b),
        placeOfSupply: (b.requesterOrg ?? b.providerOrg).state,
        subtotalPaise: q.subtotalPaise,
        cgstPaise: q.cgstPaise,
        sgstPaise: q.sgstPaise,
        igstPaise: q.igstPaise,
        totalPaise: q.totalPaise,
        notes:
          'Issued by the provider through the HNW marketplace. Healthcare services by clinical establishments may be GST-exempt; tax rates are as configured by the provider.',
        lines: {
          create: [
            {
              description: `${b.resource.title} — ${q.billableUnits} unit(s) ${UNIT_LABELS[q.unit]} × ${q.quantity}`,
              sacCode: sacFor(b.resource.kind),
              quantity: q.billableUnits * q.quantity,
              unitPaise: q.ratePaise,
              amountPaise: q.subtotalPaise,
              taxBps: q.subtotalPaise ? Math.round((q.taxPaise / q.subtotalPaise) * 10_000) : 0,
            },
          ],
        },
      },
    });
  }

  async commissionInvoice(tx: Tx, b: BookingCtx, commissionPaise: number, gstPaise: number) {
    const intra = b.providerOrg.state.trim().toLowerCase() === (process.env.HNW_STATE ?? 'Maharashtra').toLowerCase();
    return tx.invoice.create({
      data: {
        number: await this.number(tx, 'COMMISSION_INVOICE'),
        kind: 'COMMISSION_INVOICE',
        bookingId: b.id,
        issuerName: 'HNW Health & Wealth (platform)',
        issuerGstin: process.env.HNW_GSTIN ?? null,
        billedToName: b.providerOrg.legalName,
        billedToGstin: b.providerOrg.gstin,
        placeOfSupply: b.providerOrg.state,
        subtotalPaise: commissionPaise,
        cgstPaise: intra ? Math.floor(gstPaise / 2) : 0,
        sgstPaise: intra ? gstPaise - Math.floor(gstPaise / 2) : 0,
        igstPaise: intra ? 0 : gstPaise,
        totalPaise: commissionPaise + gstPaise,
        notes: `Marketplace facilitation fee for booking ${b.code}, deducted from settlement.`,
        lines: { create: [{ description: `Marketplace facilitation fee — ${b.code}`, sacCode: '998599', quantity: 1, unitPaise: commissionPaise, amountPaise: commissionPaise, taxBps: PLATFORM_FEE_GST_BPS }] },
      },
    });
  }

  async creditNote(tx: Tx, b: BookingCtx, amountPaise: number, reason: string) {
    return tx.invoice.create({
      data: {
        number: await this.number(tx, 'CREDIT_NOTE'),
        kind: 'CREDIT_NOTE',
        bookingId: b.id,
        issuerName: `${b.providerOrg.legalName} (via HNW)`,
        issuerGstin: b.providerOrg.gstin,
        ...this.billedTo(b),
        placeOfSupply: (b.requesterOrg ?? b.providerOrg).state,
        subtotalPaise: amountPaise,
        totalPaise: amountPaise,
        notes: reason,
        lines: { create: [{ description: `Refund — ${reason}`, quantity: 1, unitPaise: amountPaise, amountPaise }] },
      },
    });
  }
}

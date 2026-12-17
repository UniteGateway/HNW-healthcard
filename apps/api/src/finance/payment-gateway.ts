import { randomUUID } from 'crypto';

export interface ChargeRequest {
  amountPaise: number;
  currency: 'INR';
  idempotencyKey: string;
  description: string;
  /** Sandbox only: force a failure to exercise error handling. */
  simulateFailure?: boolean;
}

export interface ChargeResult {
  status: 'SUCCEEDED' | 'FAILED';
  gatewayRef: string;
  failureReason?: string;
}

export interface RefundResult {
  status: 'PROCESSED' | 'FAILED';
  gatewayRef: string;
}

/**
 * Payment-provider adapter boundary. HNW never holds a stored-value wallet: customer funds are collected by a
 * licensed payment aggregator and settled to providers through it. Card data never touches HNW servers.
 */
export interface PaymentGateway {
  readonly name: string;
  charge(req: ChargeRequest): Promise<ChargeResult>;
  refund(gatewayRef: string, amountPaise: number, idempotencyKey: string): Promise<RefundResult>;
  payout(orgId: string, amountPaise: number, idempotencyKey: string): Promise<{ gatewayRef: string }>;
}

/** Deterministic sandbox used for development, demos and automated tests. */
export class SandboxGateway implements PaymentGateway {
  readonly name = 'sandbox';
  async charge(req: ChargeRequest): Promise<ChargeResult> {
    if (req.simulateFailure) return { status: 'FAILED', gatewayRef: `sbx_fail_${randomUUID()}`, failureReason: 'Card declined (sandbox)' };
    return { status: 'SUCCEEDED', gatewayRef: `sbx_pay_${randomUUID()}` };
  }
  async refund(): Promise<RefundResult> {
    return { status: 'PROCESSED', gatewayRef: `sbx_rfnd_${randomUUID()}` };
  }
  async payout(): Promise<{ gatewayRef: string }> {
    return { gatewayRef: `sbx_payout_${randomUUID()}` };
  }
}

/**
 * Placeholder for a production aggregator (e.g. Razorpay Route / Cashfree Easy Split). Deliberately throws until
 * merchant onboarding, keys and a signed agreement exist — enabling it is a paid, irreversible business step.
 */
export class UnconfiguredGateway implements PaymentGateway {
  constructor(readonly name: string) {}
  private fail(): never {
    throw new Error(`Payment gateway "${this.name}" is not configured. Use PAYMENT_GATEWAY=sandbox.`);
  }
  charge(): Promise<ChargeResult> {
    this.fail();
  }
  refund(): Promise<RefundResult> {
    this.fail();
  }
  payout(): Promise<{ gatewayRef: string }> {
    this.fail();
  }
}

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');
export function gatewayFactory(): PaymentGateway {
  const name = process.env.PAYMENT_GATEWAY ?? 'sandbox';
  return name === 'sandbox' ? new SandboxGateway() : new UnconfiguredGateway(name);
}

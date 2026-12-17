import { Logger } from '@nestjs/common';

/**
 * SMS provider boundary. Real delivery (e.g. MSG91, Gupshup, AWS SNS) needs a paid account and DLT-registered
 * templates under TRAI rules, so it is deliberately not configured. The sandbox records messages for development.
 */
export interface SmsGateway {
  readonly name: string;
  readonly isSandbox: boolean;
  send(to: string, message: string): Promise<void>;
}

export class SandboxSms implements SmsGateway {
  readonly name = 'sandbox';
  readonly isSandbox = true;
  private readonly log = new Logger('SandboxSms');
  async send(to: string, message: string) {
    // Never log codes in production; this adapter is refused there (see smsFactory).
    this.log.log(`SMS to ******${to.slice(-4)}: ${message.replace(/\d{6}/, '######')}`);
  }
}

export class UnconfiguredSms implements SmsGateway {
  readonly isSandbox = false;
  constructor(readonly name: string) {}
  async send(): Promise<void> {
    throw new Error(`SMS provider "${this.name}" is not configured.`);
  }
}

export const SMS_GATEWAY = Symbol('SMS_GATEWAY');
export function smsFactory(): SmsGateway {
  const name = process.env.SMS_PROVIDER ?? 'sandbox';
  // HNW_DEMO_MODE=true keeps test-mode codes on screen for a public demo with sample data only. Never set it for real users.
  if (name === 'sandbox' && process.env.NODE_ENV === 'production' && process.env.HNW_DEMO_MODE !== 'true') return new UnconfiguredSms('sandbox-in-production');
  return name === 'sandbox' ? new SandboxSms() : new UnconfiguredSms(name);
}

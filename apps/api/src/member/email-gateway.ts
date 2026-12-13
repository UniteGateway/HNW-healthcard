import { Logger } from '@nestjs/common';

/**
 * Email provider boundary. Real delivery (e.g. Amazon SES Mumbai, SendGrid) needs a paid account and a verified sending
 * domain, so it is not configured. The sandbox logs a redacted line; links are returned to the caller in development.
 */
export interface EmailGateway {
  readonly name: string;
  readonly isSandbox: boolean;
  send(to: string, subject: string, text: string): Promise<void>;
}

export class SandboxEmail implements EmailGateway {
  readonly name = 'sandbox';
  readonly isSandbox = true;
  private readonly log = new Logger('SandboxEmail');
  async send(to: string, subject: string) {
    this.log.log(`Email to ${to.replace(/^(.).*(@.*)$/, '$1•••$2')}: ${subject}`);
  }
}

export class UnconfiguredEmail implements EmailGateway {
  readonly isSandbox = false;
  constructor(readonly name: string) {}
  async send(): Promise<void> {
    throw new Error(`Email provider "${this.name}" is not configured.`);
  }
}

export const EMAIL_GATEWAY = Symbol('EMAIL_GATEWAY');
export function emailFactory(): EmailGateway {
  const name = process.env.EMAIL_PROVIDER ?? 'sandbox';
  if (name === 'sandbox' && process.env.NODE_ENV === 'production') return new UnconfiguredEmail('sandbox-in-production');
  return name === 'sandbox' ? new SandboxEmail() : new UnconfiguredEmail(name);
}

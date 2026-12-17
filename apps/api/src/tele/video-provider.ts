import { randomBytes } from 'crypto';

/**
 * Video/audio calling adapter. Production needs a provider with Indian data residency and end-to-end encryption
 * (a paid service the owner must choose). The sandbox issues room ids and tokens but transmits no media.
 */
export interface VideoProvider {
  readonly name: string;
  readonly live: boolean;
  createRoom(consultId: string): Promise<{ roomId: string }>;
  joinToken(roomId: string, userId: string, role: 'doctor' | 'patient'): Promise<{ token: string; expiresAt: string }>;
}

export class SandboxVideoProvider implements VideoProvider {
  readonly name = 'sandbox';
  readonly live = false;
  async createRoom(consultId: string) {
    return { roomId: `sbx_room_${consultId.slice(-8)}_${randomBytes(4).toString('hex')}` };
  }
  async joinToken(roomId: string, userId: string, role: 'doctor' | 'patient') {
    void roomId;
    void userId;
    void role;
    return { token: `sbx_${randomBytes(16).toString('base64url')}`, expiresAt: new Date(Date.now() + 2 * 3_600_000).toISOString() };
  }
}

export class UnconfiguredVideoProvider implements VideoProvider {
  readonly live = true;
  constructor(readonly name: string) {}
  private fail(): never {
    throw new Error(`Video provider "${this.name}" is not configured. Use VIDEO_PROVIDER=sandbox.`);
  }
  createRoom(): Promise<{ roomId: string }> {
    this.fail();
  }
  joinToken(): Promise<{ token: string; expiresAt: string }> {
    this.fail();
  }
}

export const VIDEO_PROVIDER = Symbol('VIDEO_PROVIDER');
export function videoFactory(): VideoProvider {
  const name = process.env.VIDEO_PROVIDER ?? 'sandbox';
  return name === 'sandbox' ? new SandboxVideoProvider() : new UnconfiguredVideoProvider(name);
}

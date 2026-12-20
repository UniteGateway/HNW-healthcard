import { randomBytes } from 'crypto';

/**
 * Video/audio calling adapter. Production needs a provider with Indian data residency and end-to-end encryption
 * (a paid service the owner must choose). The sandbox connects the two browsers directly (WebRTC peer-to-peer,
 * DTLS-SRTP encrypted) with the HNW API relaying only the connection setup over the authenticated socket.
 * Without a TURN relay some networks (strict corporate or mobile NAT) cannot connect; a provider fixes that.
 */
export interface IceServer { urls: string | string[]; username?: string; credential?: string }

export function iceServers(): IceServer[] {
  try {
    const v = process.env.WEBRTC_ICE_SERVERS;
    if (v) return JSON.parse(v) as IceServer[];
  } catch {
    /* fall through to the default */
  }
  return [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
}

export interface VideoProvider {
  readonly name: string;
  readonly live: boolean;
  createRoom(consultId: string): Promise<{ roomId: string }>;
  joinToken(roomId: string, userId: string, role: 'doctor' | 'patient'): Promise<{ token: string; expiresAt: string; peerToPeer?: boolean; iceServers?: IceServer[] }>;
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
    return { token: `sbx_${randomBytes(16).toString('base64url')}`, expiresAt: new Date(Date.now() + 2 * 3_600_000).toISOString(), peerToPeer: true, iceServers: iceServers() };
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

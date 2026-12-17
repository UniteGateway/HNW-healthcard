import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';
import { SESSION_COOKIE } from '../auth/auth.guard';
import { isSupport } from '../common/access';

/**
 * Real-time channel (socket.io, path /api/ws).
 * Rooms: resource:<id> (public availability changes), user:<id> and org:<id> (private booking updates), support (agents).
 * Payloads carry identifiers only — clients refetch via the authorised REST API.
 */
@WebSocketGateway({ path: '/api/ws', cors: { origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000', credentials: true } })
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger('Realtime');
  @WebSocketServer() server!: Server;

  constructor(private readonly auth: AuthService) {}

  async handleConnection(client: Socket) {
    const cookie = client.handshake.headers.cookie ?? '';
    const token =
      (client.handshake.auth?.token as string | undefined) ??
      cookie
        .split(';')
        .map((c) => c.trim().split('='))
        .find(([k]) => k === SESSION_COOKIE)?.[1];
    if (!token) return;
    const user = await this.auth.resolveToken(decodeURIComponent(token));
    if (!user) return;
    client.data.userId = user.id;
    await client.join(`user:${user.id}`);
    for (const m of user.memberships) await client.join(`org:${m.orgId}`);
    if (isSupport(user)) await client.join('support');
  }

  @SubscribeMessage('watch-resource')
  async watch(@ConnectedSocket() client: Socket, @MessageBody() resourceId: string) {
    if (typeof resourceId === 'string' && resourceId.length < 40) await client.join(`resource:${resourceId}`);
    return { ok: true };
  }

  emit(rooms: string[], event: string, payload: Record<string, unknown>) {
    if (!this.server) return;
    try {
      this.server.to(rooms).emit(event, payload);
    } catch (e) {
      this.logger.warn(`emit failed: ${(e as Error).message}`);
    }
  }
}

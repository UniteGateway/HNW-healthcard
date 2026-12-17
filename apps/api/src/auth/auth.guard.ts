import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { PlatformRole } from '@prisma/client';
import { IS_PUBLIC, PLATFORM_ROLES } from '../common/auth.decorators';
import { AuthService } from './auth.service';

export const SESSION_COOKIE = 'hnw_session';

export function extractToken(req: Pick<Request, 'headers'> & { cookies?: Record<string, string> }): string | null {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return h.slice(7);
  return req.cookies?.[SESSION_COOKIE] ?? null;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const token = extractToken(req);
    const user = token ? await this.auth.resolveToken(token) : null;
    if (user) req.user = user;
    if (isPublic) return true;
    if (!user) throw new UnauthorizedException('Sign in required');
    const roles = this.reflector.getAllAndOverride<PlatformRole[]>(PLATFORM_ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (roles?.length && !roles.includes(user.platformRole)) throw new ForbiddenException('Insufficient permissions');
    return true;
  }
}

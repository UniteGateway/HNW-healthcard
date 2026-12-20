import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { NestExpressApplication } from '@nestjs/platform-express';

/** Shared HTTP configuration for main.ts and tests. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use(cookieParser());
  // Report and record uploads arrive as base64 JSON (5 MB file limit ≈ 7 MB encoded).
  const http = app as unknown as NestExpressApplication;
  http.useBodyParser('json', { limit: '8mb' });
  http.useBodyParser('urlencoded', { extended: false, limit: '1mb' });
  // Behind a proxy (Cloudflare worker, Render) the client address comes from X-Forwarded-For.
  if (process.env.TRUST_PROXY) http.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000', credentials: true });
  app.enableShutdownHooks();
  return app;
}

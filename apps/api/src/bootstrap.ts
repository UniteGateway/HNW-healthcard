import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { json, urlencoded } from 'express';

/** Shared HTTP configuration for main.ts and tests. */
export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use(cookieParser());
  // Report and record uploads arrive as base64 JSON (5 MB file limit ≈ 7 MB encoded).
  app.use(json({ limit: '8mb' }));
  app.use(urlencoded({ extended: false, limit: '1mb' }));
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000', credentials: true });
  app.enableShutdownHooks();
  return app;
}

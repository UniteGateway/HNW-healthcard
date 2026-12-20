// Cloudflare gateway for the HNW API: every request goes to one container running
// the NestJS server (apps/api/Dockerfile). Secrets set on this worker with
// `wrangler secret put` are passed to the container as environment variables.
import { Container } from '@cloudflare/containers';

interface Env {
  HNW_API: DurableObjectNamespace<HnwApi>;
  DATABASE_URL: string;
  JWT_SECRET: string;
  PHI_ENCRYPTION_KEY: string;
  WEB_ORIGIN: string;
  WEBAUTHN_RP_ID: string;
  SEED_DEMO_DATA?: string;
  HNW_DEMO_MODE?: string;
  ANTHROPIC_API_KEY?: string;
}

const PASS_THROUGH = [
  'DATABASE_URL', 'JWT_SECRET', 'PHI_ENCRYPTION_KEY', 'WEB_ORIGIN', 'WEBAUTHN_RP_ID',
  'SEED_DEMO_DATA', 'HNW_DEMO_MODE', 'ANTHROPIC_API_KEY',
] as const;

export class HnwApi extends Container<Env> {
  defaultPort = 4000;
  sleepAfter = '30m';
  enableInternet = true;

  constructor(ctx: DurableObjectState<{}>, env: Env) {
    super(ctx, env);
    const vars: Record<string, string> = {
      NODE_ENV: 'production',
      PORT: '4000',
      STORAGE_PROVIDER: 'local',
      STORAGE_DIR: '/tmp/hnw-storage',
      PAYMENT_GATEWAY: 'sandbox',
      SMS_PROVIDER: 'sandbox',
      EMAIL_PROVIDER: 'sandbox',
      VIDEO_PROVIDER: 'sandbox',
    };
    for (const k of PASS_THROUGH) {
      const v = env[k];
      if (typeof v === 'string' && v) vars[k] = v;
    }
    this.envVars = vars;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // One shared instance: the API keeps per-process state (rate limits, live queues).
    return env.HNW_API.getByName('primary').fetch(request);
  },
};

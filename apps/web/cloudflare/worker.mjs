// Single Cloudflare worker for the HNW demo: the website (OpenNext) plus the API server,
// which runs in a Cloudflare Container built from apps/api/Dockerfile.demo.
// Requests to /api go to the container; everything else goes to the website.
import { Container, getContainer } from '@cloudflare/containers';


export class HnwApi extends Container {
  defaultPort = 4000;
  // Sample data resets when the container sleeps; any request keeps it awake.
  sleepAfter = '30m';
  // The demo uses sandbox providers only, so the container needs no internet access.
  enableInternet = false;

  constructor(ctx, env) {
    super(ctx, env);
    this.envVars = {
      WEB_ORIGIN: env.WEB_ORIGIN,
      WEBAUTHN_RP_ID: new URL(env.WEB_ORIGIN).hostname,
      TRUST_PROXY: '1',
      HNW_DEMO_MODE: 'true',
      PAYMENT_GATEWAY: 'sandbox',
      SMS_PROVIDER: 'sandbox',
      EMAIL_PROVIDER: 'sandbox',
      VIDEO_PROVIDER: 'sandbox',
    };
  }

  // Loading the sample data takes longer than the library's default start limit.
  async ready() {
    if (this.ctx.container.running && (await this.getState()).status === 'healthy') return;
    this.starting ??= this.startWithRetries().finally(() => { this.starting = undefined; });
    await this.starting;
  }

  // A start can fail briefly while Cloudflare replaces the container during a deploy.
  async startWithRetries() {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.startAndWaitForPorts({
          ports: this.defaultPort,
          cancellationOptions: { instanceGetTimeoutMS: 60_000, portReadyTimeoutMS: 180_000 },
        });
      } catch (e) {
        if (attempt === 4) throw e;
        console.warn(`API container start attempt ${attempt} failed, retrying:`, e);
        await new Promise((r) => setTimeout(r, 3000 * attempt));
      }
    }
  }

  async fetch(request) {
    try {
      await this.ready();
    } catch (e) {
      console.error('API container did not start:', e);
      return Response.json(
        { statusCode: 503, message: 'The demo server is starting. Please try again in a minute.' },
        { status: 503, headers: { 'Retry-After': '30' } },
      );
    }
    return super.fetch(request);
  }
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname !== '/api' && !pathname.startsWith('/api/')) {
      // Loaded on first use so the worker starts within Cloudflare's start-up CPU limit.
      const { default: website } = await import('../.open-next/worker.js');
      return website.fetch(request, env, ctx);
    }
    const headers = new Headers(request.headers);
    headers.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') ?? '0.0.0.0');
    headers.set('X-Forwarded-Proto', 'https');
    headers.delete('cf-container-target-port');
    return getContainer(env.HNW_API, 'demo').fetch(new Request(request, { headers }));
  },
};

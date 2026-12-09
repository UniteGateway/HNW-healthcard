# Deployment guide

## Local development
Requires Node 22, pnpm 10 and PostgreSQL 16.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # set JWT_SECRET and PHI_ENCRYPTION_KEY (openssl rand -base64 32)
docker compose -f infrastructure/docker-compose.yml up -d   # or a local PostgreSQL
pnpm build:packages
pnpm db:migrate                             # prisma migrate deploy
pnpm db:seed                                # fictional sample data; password HnwDemo@2026
pnpm dev:api                                # http://localhost:4000/api, docs at /api/docs
pnpm dev:web                                # http://localhost:3000
```

Demo accounts (all `@hnw-demo.example`): `superadmin`, `admin`, `support`, `member`, `hospital`, `lab`, `equipment`, `agency`, `doctor`, `pending.hospital`. The login page offers one-click chips.

## Environment
| Variable | App | Notes |
|---|---|---|
| `DATABASE_URL` | api | PostgreSQL |
| `JWT_SECRET` | api | ≥32 random bytes |
| `PHI_ENCRYPTION_KEY` | api | 32 bytes, base64; **losing it makes stored patient data unreadable** |
| `WEB_ORIGIN` | api | CORS origin |
| `PAYMENT_GATEWAY` | api | `sandbox` only for now |
| `API_URL` | web | Where `/api/*` is proxied (default `http://localhost:4000`) |
| `NEXT_PUBLIC_WS_URL` | web | socket.io origin if different from `host:4000` |

## Production (not performed — requires the owner's approval)
Nothing has been deployed. Recommended shape: containers for `api` and `web` behind TLS, managed PostgreSQL with PITR, secrets in a secrets manager, `prisma migrate deploy` as a release step, and the expiry job moved to a single scheduled worker. Never run `db:seed` in production.

# Architecture

```
HNW-healthcard/
  apps/
    api/        NestJS 11 + Prisma 6 + PostgreSQL 16   (REST under /api, OpenAPI at /api/docs, socket.io at /api/ws)
    web/        Next.js 15 (App Router) + Tailwind + TanStack Query + RHF/Zod + Recharts
  packages/
    validation/   Zod schemas, enums, pricing, cancellation, compliance, eligibility, booking state machine, screen inventory
    ui/           Shared React components (buttons, cards, tables, notices, modal, tabs, skeletons…)
    design-tokens/ Brand colours, radius, typography, shadows
  tests/e2e/    Chromium smoke test against the running stack
  scripts/      Doc generators
  docs/         This documentation
```

## Principles

* **Domain rules live once**, in `@hnw/validation`, and are imported by both the API and the web app. The quote a member sees is computed by the same function the server uses to charge. Eligibility, cancellation refunds and compliance requirements are shared the same way.
* **The server is the authority.** The UI hides actions the user cannot take (`allowedActions` is computed server-side), but every rule is enforced again in the API.
* **Money is integer paise; rates are basis points.** No floating-point currency.
* **Concurrency.** Booking approval runs in a transaction holding `SELECT … FOR UPDATE` on the resource row, so concurrent approvals can't oversell capacity. A test fires four approvals at once against a capacity-1 OT and exactly one succeeds.
* **Isolation.** Every org-scoped endpoint calls `requireOrgRole(user, orgId, minRole)`. Non-members get a 404, not a 403, so the endpoint doesn't confirm the organisation exists.
* **Sensitive data separation.** Patient-identifiable booking details live in `BookingPatientInfo`, encrypted with AES-256-GCM. Analytics queries never touch that table.

## Request flow

Browser → Next.js (`/api/*` is rewritten to the API, so the session cookie is first-party) → NestJS global guards (rate limit, then auth) → controller (Zod pipe) → service (Prisma transaction, audit log, notifications) → socket.io event carrying ids only → clients invalidate their TanStack queries and refetch through the authorised REST endpoints.

## Deployment boundaries (target)

| Component | Notes |
|---|---|
| Web | Stateless; any Node host or container |
| API | Stateless apart from the in-process expiry interval (move it to a worker or cron before running more than one replica) |
| PostgreSQL | Managed, encrypted at rest, PITR backups |
| `PHI_ENCRYPTION_KEY` | Secrets manager / KMS; rotate with re-encryption job (not yet built) |
| Object storage | Planned for credential documents |

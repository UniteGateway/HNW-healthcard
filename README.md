# HNW — Health & Wealth

_One Card for Health & Wealth Solutions_ · www.hnw.one

Monorepo for the HNW platform. The first module delivered is the **Healthcare Infrastructure & Resource Rental Marketplace** (Module 29): operation theatre hiring, doctor and medical staffing, hospital bed capacity, and diagnostic lab and equipment rental, with B2B and eligible B2C booking.

> Demo data is entirely fictional and marked "(Sample)". Payments use a sandbox gateway. Availability shown on HNW is indicative and never guaranteed — in an emergency call 112 (ambulance 108).

## Quick start
```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # fill JWT_SECRET, PHI_ENCRYPTION_KEY
docker compose -f infrastructure/docker-compose.yml up -d
pnpm build:packages && pnpm db:migrate && pnpm db:seed
pnpm dev:api    # :4000  (Swagger: /api/docs)
pnpm dev:web    # :3000
```
Sign in with any demo account at `/login` (password `HnwDemo@2026`).

## Tests
`pnpm test` (unit + API integration) · `pnpm test:e2e` (requires the stack to be running).

## Docs
Progress and roadmap: [`HNW_PROGRESS.md`](HNW_PROGRESS.md). Everything else is in [`docs/`](docs): architecture, database schema, API, roles, workflows, security and compliance, testing, deployment, feature status, and the 469-screen inventory.

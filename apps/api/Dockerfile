# HNW API server image (used by Cloudflare Containers; works on any Docker host).
# Build from the repository root:  docker build -f apps/api/Dockerfile .
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* && corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile \
  && pnpm build:packages \
  && pnpm --filter @hnw/api build
ENV NODE_ENV=production PORT=4000 STORAGE_DIR=/tmp/hnw-storage
EXPOSE 4000
WORKDIR /app/apps/api
# Apply database migrations, optionally load the sample data, then start.
CMD ["sh", "-c", "npx prisma migrate deploy && if [ \"$SEED_DEMO_DATA\" = \"true\" ]; then node -r ts-node/register/transpile-only prisma/seed.ts; fi && exec node dist/main.js"]

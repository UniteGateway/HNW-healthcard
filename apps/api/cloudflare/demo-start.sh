#!/bin/sh
# Starts the self-contained HNW demo server: a private PostgreSQL inside the container,
# fresh fictional sample data, then the API. Data resets whenever the container restarts.
set -e
export PGDATA=/tmp/pgdata
SOCK=/tmp/pgsock
mkdir -p "$PGDATA" "$SOCK" && chown postgres:postgres "$PGDATA" "$SOCK"
gosu postgres initdb -D "$PGDATA" -U postgres --auth=trust -c dynamic_shared_memory_type=mmap -c shared_buffers=64MB >/dev/null
# Unix socket only (no TCP) and mmap shared memory: both work in Cloudflare's microVMs.
if ! gosu postgres pg_ctl -D "$PGDATA" -l /tmp/pg.log -w -t 120 \
  -o "-c listen_addresses='' -c unix_socket_directories=$SOCK -c dynamic_shared_memory_type=mmap -c shared_buffers=64MB -c huge_pages=off -c fsync=off -c synchronous_commit=off -c full_page_writes=off" start; then
  echo "PostgreSQL failed to start:"; cat /tmp/pg.log; exit 1
fi
gosu postgres createdb -h "$SOCK" hnw
export DATABASE_URL="postgresql://postgres@localhost/hnw?host=$SOCK"
# Secrets are generated per container start unless the worker passes them in.
export JWT_SECRET="${JWT_SECRET:-$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")}"
export PHI_ENCRYPTION_KEY="${PHI_ENCRYPTION_KEY:-$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))")}"
cd /app/apps/api
./node_modules/.bin/prisma migrate deploy
node -r ts-node/register/transpile-only prisma/seed.ts
exec node dist/main.js

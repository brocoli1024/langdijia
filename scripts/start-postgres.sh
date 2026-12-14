#!/bin/sh
set -eu
: "${AUTH_SECRET:?Missing stable authentication secret}"
: "${FIELD_ENCRYPTION_KEY:?Missing stable encryption key}"
: "${NEON_DATABASE_URL:?Missing Neon direct connection string}"
export DATABASE_URL="$NEON_DATABASE_URL"
node -e 'if (!URL.canParse(process.env.DATABASE_URL)) throw Error("Invalid database URL"); const u = new URL(process.env.DATABASE_URL); if (!["postgresql:", "postgres:"].includes(u.protocol) || !["require","verify-full"].includes(u.searchParams.get("sslmode"))) throw Error("PostgreSQL with TLS required")'
./node_modules/.bin/prisma migrate deploy --schema prisma/postgres/schema.prisma
node scripts/bootstrap-postgres.mjs
if [ "${STORAGE_PROVIDER:-}" = s3 ]; then
  ./node_modules/.bin/tsx scripts/check-storage.ts
fi
exec npm run serve -- -H 0.0.0.0

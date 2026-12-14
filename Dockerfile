FROM node:24-bookworm-slim AS sqlite
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --legacy-peer-deps
COPY . .
RUN export DATABASE_URL=file:./pawmatch.db && npm run db:reset && npm run build && rm -rf .local && rm -f .env
ENV NODE_ENV=production NEXT_PUBLIC_DEMO_MODE=true DATABASE_URL=file:./pawmatch.db
EXPOSE 3000
CMD ["sh","scripts/start-hosted.sh"]

FROM sqlite AS hosted
RUN node scripts/postgres-schema.mjs && \
    DATABASE_URL=postgresql://localhost/build ./node_modules/.bin/prisma generate --schema prisma/postgres/schema.prisma
ENV DATABASE_URL=""
CMD ["sh","scripts/start-postgres.sh"]

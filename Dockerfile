FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --legacy-peer-deps
COPY . .
RUN npm run db:reset && npm run build && rm -rf .local && rm -f .env
ENV NODE_ENV=production NEXT_PUBLIC_DEMO_MODE=true DATABASE_URL=file:./pawmatch.db
EXPOSE 3000
CMD ["sh","-c","./node_modules/.bin/prisma migrate deploy && exec npm run serve -- -H 0.0.0.0"]

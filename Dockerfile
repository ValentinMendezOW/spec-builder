FROM node:22-alpine

RUN apk add --no-cache libc6-compat openssl

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV DEMO_MODE=true
ENV DATABASE_URL=file:/tmp/specbuilder-build.db
ENV JIRA_WRITE_ENABLED=false

RUN corepack enable && corepack prepare pnpm@10.14.0 --activate

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm db:generate && pnpm build

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV DATABASE_URL=file:/data/specbuilder.db

RUN mkdir -p /data && chown node:node /data

USER node

EXPOSE 3000
VOLUME ["/data"]

HEALTHCHECK --interval=10s --timeout=3s --start-period=45s --retries=10 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/health" >/dev/null || exit 1

CMD ["sh", "-c", "set -eu; pnpm db:migrate; if [ \"${SEED_DEMO:-false}\" = \"true\" ] && [ ! -f /data/.demo-seeded ]; then pnpm db:seed; touch /data/.demo-seeded; fi; exec pnpm start"]

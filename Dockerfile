# ---------------------------------------------------------------------
# Stage 1: Build shared, backend API/MCP, and React frontend SPA
# ---------------------------------------------------------------------
FROM node:22-alpine AS builder
WORKDIR /app

# Copy workspace manifests first for efficient layer caching
COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY apps/evals/package.json ./apps/evals/

RUN npm install --no-audit --no-fund

# Copy source code and official dataset
COPY packages ./packages
COPY apps ./apps
COPY dataset ./dataset

RUN npm run build

# ---------------------------------------------------------------------
# Stage 2: Minimal production runtime (single-origin API + /mcp + SPA)
# ---------------------------------------------------------------------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY apps/api/drizzle.config.ts ./apps/api/drizzle.config.ts
COPY apps/api/src/db ./apps/api/src/db
COPY --from=builder /app/apps/web/dist ./apps/web/dist
COPY dataset ./dataset

RUN npm install --omit=dev --no-audit --no-fund && chown -R node:node /app

USER node
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-4000}/health || exit 1

CMD ["node", "apps/api/dist/server.js"]

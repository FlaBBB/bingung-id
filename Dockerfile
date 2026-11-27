# syntax=docker/dockerfile:1

# Dependencies first: a source edit must not reinstall node_modules.
FROM oven/bun:1-alpine AS deps
WORKDIR /app
COPY package.json ./
COPY server/package.json server/package.json
COPY web/package.json web/package.json
COPY server/bun.lock server/bun.lock
COPY web/bun.lock web/bun.lock
RUN cd server && bun install --frozen-lockfile
RUN cd web && bun install --frozen-lockfile

# Frontend bundle.
FROM deps AS build
COPY web ./web
RUN cd web && bun run build

# Runtime: one process serves the API and the built frontend on the same origin.
FROM oven/bun:1-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3101 \
    SERVE_WEB=1

COPY --from=deps /app/server ./server
COPY server/src ./server/src
COPY server/tsconfig.json ./server/tsconfig.json
COPY --from=build /app/web/dist ./web/dist

# .reports is written at runtime; give the unprivileged user a writable sink.
RUN mkdir -p /app/.reports && chown -R bun:bun /app
USER bun

EXPOSE 3101

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
	CMD wget -qO- http://127.0.0.1:3101/api/health >/dev/null || exit 1

CMD ["bun", "server/src/index.ts"]

# syntax=docker/dockerfile:1
FROM oven/bun:1.4.5-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN bun install --frozen-lockfile
COPY . .
# Vite builds apps/web/dist; bun bundles the Elysia server into apps/api/dist/server.js.
RUN bun run build

# Runtime ships only the two build outputs: no node_modules, no sources.
FROM oven/bun:1.4.5-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 REPORT_PATH=/app/.reports/reports.jsonl DATABASE_PATH=/app/.data/bingung.db
COPY --from=build --chown=bun:bun /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=bun:bun /app/apps/web/dist ./apps/web/dist
# deploy.sh on the VPS copies this file out of the image, so compose changes ship with the code.
COPY deploy/docker-compose.prod.yml ./deploy/docker-compose.prod.yml
# Writable state: the "report a wrong map" sink and the SQLite file (both volumes in prod).
RUN mkdir -p /app/.reports /app/.data && chown bun:bun /app/.reports /app/.data
USER bun
EXPOSE 3000
CMD ["bun", "apps/api/dist/server.js"]

# syntax=docker/dockerfile:1
FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
RUN npm install -g pnpm@10.30.0
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm build

# Only the standalone server bundle ships; no node_modules install at runtime.
FROM base AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# deploy.sh on the VPS copies this file out of the image, so compose changes ship with the code.
COPY deploy/docker-compose.prod.yml ./deploy/docker-compose.prod.yml
USER node
EXPOSE 3000
CMD ["node", "server.js"]

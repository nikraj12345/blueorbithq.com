# syntax=docker/dockerfile:1.7
# Build:  docker build --build-arg API_URL=http://api.internal:4000 -t earthempire-web .
# API_URL is baked into the /api/v1 rewrite at build time, so build once per environment.

FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS build
ARG API_URL=http://localhost:4000
ENV API_URL=$API_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Standalone output: a minimal server.js with only the files it needs.
FROM base AS runtime
ENV NODE_ENV=production PORT=3100 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3100
CMD ["node", "server.js"]

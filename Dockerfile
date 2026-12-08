# syntax=docker/dockerfile:1
# One image for the whole app: the API serves the built React client (as on Render, see render.yaml).

FROM node:24-slim AS base
# Prisma's migration engine needs OpenSSL; pnpm comes from each package.json's packageManager field.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

FROM base AS client
WORKDIR /app/client
COPY client/package.json client/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY client/ ./
RUN pnpm build

FROM base AS server-deps
WORKDIR /app/server
COPY server/package.json server/pnpm-lock.yaml server/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

FROM base AS app
WORKDIR /app/server
COPY --from=server-deps /app/server/node_modules ./node_modules
COPY server/ ./
# prisma7.config.ts requires DATABASE_URL, but generating the client never connects; compose supplies the real one.
RUN DATABASE_URL=postgresql://build-only@localhost/unused ./node_modules/.bin/prisma generate
# app.ts serves ../client/dist when it exists.
COPY --from=client /app/client/dist /app/client/dist
USER node
EXPOSE 8080
# Migrate, seed (both safe to repeat), then serve: the package.json scripts, run directly because the
# node user has no corepack-cached pnpm.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && ./node_modules/.bin/tsx prisma/seed.ts && exec ./node_modules/.bin/tsx server.ts"]

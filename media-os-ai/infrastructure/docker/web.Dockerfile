# syntax=docker/dockerfile:1
# Imagen de producción del panel web (Next.js standalone).
# Contexto de construcción: la raíz del monorepo (media-os-ai/).
#   docker build -f infrastructure/docker/web.Dockerfile -t media-os-web .
# Las variables NEXT_PUBLIC_SUPABASE_* se leen en tiempo de ejecución: la misma
# imagen sirve para cualquier entorno.

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable

FROM base AS deps
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/media-processing/package.json packages/media-processing/
COPY packages/ai/package.json packages/ai/
COPY packages/publishing/package.json packages/publishing/
COPY apps/worker/package.json apps/worker/
COPY tests/package.json tests/
RUN pnpm install --frozen-lockfile --filter @media-os/web...

FROM deps AS build
COPY packages/core packages/core
COPY packages/ai packages/ai
COPY packages/publishing packages/publishing
COPY apps/web apps/web
RUN pnpm --filter @media-os/web build

FROM node:22-bookworm-slim AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app app
COPY --from=build --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]

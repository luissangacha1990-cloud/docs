# syntax=docker/dockerfile:1
# Imagen del worker de procesamiento multimedia (FFmpeg).
# Contexto de construcción: la raíz del monorepo (media-os-ai/).
#   docker build -f infrastructure/docker/worker.Dockerfile -t media-os-worker .

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable

FROM base AS build
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/core/package.json packages/core/
COPY packages/media-processing/package.json packages/media-processing/
COPY packages/publishing/package.json packages/publishing/
COPY tests/package.json tests/
RUN pnpm install --frozen-lockfile --filter @media-os/worker...
COPY packages/core packages/core
COPY packages/media-processing packages/media-processing
COPY packages/publishing packages/publishing
COPY apps/worker apps/worker
RUN pnpm --filter @media-os/worker build

FROM node:22-bookworm-slim AS runner
# ffmpeg/ffprobe + fuentes para los subtítulos incrustados (libass).
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core fontconfig \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production WORKER_TMP_DIR=/work
WORKDIR /app
RUN groupadd --system --gid 1001 app && useradd --system --uid 1001 --gid app app \
  && mkdir /work && chown app:app /work
COPY --from=build --chown=app:app /repo/apps/worker/dist/main.mjs ./main.mjs
USER app
CMD ["node", "main.mjs"]

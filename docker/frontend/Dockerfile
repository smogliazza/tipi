# Frontend (contexto: frontend/). Etapas: dev (Vite) y prod (Caddy sirve el build estático,
# termina HTTPS y enruta /api al backend; el Caddyfile se monta desde docker/caddy/).
FROM node:22-bookworm-slim AS dev

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack install && pnpm install --frozen-lockfile

COPY . .

EXPOSE 5173
CMD ["pnpm", "dev", "--host", "0.0.0.0"]

# --- Producción ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack install && pnpm install --frozen-lockfile
COPY . .
# Solo variables públicas: todo VITE_* termina en el navegador.
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN pnpm build

FROM caddy:2.10-alpine AS prod
COPY --from=build /app/dist /srv
EXPOSE 80 443 443/udp

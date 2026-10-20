# Backend NestJS (contexto: backend/). Etapas:
#   dev      desarrollo con recarga (compose.yaml; docs/development/local-setup.md)
#   migrate  migraciones + idiomas, una vez por despliegue (compose.prod.yaml)
#   prod     servidor de producción, liviano y sin herramientas de desarrollo
# dev y migrate usan la imagen completa (no -slim) porque trae OpenSSL, que necesita el
# motor de migraciones de Prisma, sin depender de apt durante el build.
FROM node:22-bookworm AS dev

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack install && pnpm install --frozen-lockfile

COPY . .
RUN pnpm db:generate

EXPOSE 3000
# Se regenera el cliente al arrancar porque src/ se monta desde el host.
CMD ["sh", "-c", "pnpm db:generate && pnpm start:dev"]

# --- Producción (docs/operations/deployment.md) --------------------------------

FROM node:22-bookworm AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack install && pnpm install --frozen-lockfile
COPY . .
RUN pnpm db:generate && pnpm build

# Una vez por despliegue, antes del backend: `prisma migrate deploy` (no destructivo) e idiomas.
FROM build AS migrate
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && pnpm exec tsx prisma/seed.ts --only=reference"]

FROM node:22-bookworm AS prod-deps
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack install && pnpm install --frozen-lockfile --prod --ignore-scripts

FROM node:22-bookworm-slim AS prod
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/dist ./dist
# Plantilla y diccionario de las cuentas demo (se leen en tiempo de ejecución).
COPY --from=build /app/prisma/seed-data ./prisma/seed-data
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]

# Backend NestJS — imagen de DESARROLLO (contexto: backend/). Ver docs/development/local-setup.md.
# Se usa la imagen completa (no -slim) porque trae OpenSSL, que necesita el motor de
# migraciones de Prisma, sin depender de apt durante el build. La imagen de
# producción (más liviana) se define en la Fase 7.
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

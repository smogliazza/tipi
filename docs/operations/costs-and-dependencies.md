# Costes y dependencias

> Revisión de la Fase 7 (2026-10-20). Los precios son **orientativos**: se tomaron de comparadores y reseñas (no de las páginas oficiales) y cambian seguido. Verificarlos antes de contratar.

## Costes mensuales estimados

| Concepto | Opción | Coste aproximado | Notas |
|----------|--------|------------------|-------|
| Servidor | Hetzner Cloud CX23 (2 vCPU, 4 GB, 20 TB de tráfico) | ≈ 5,50–6 €/mes | Subió en 2026 y, al consultarlo, figuraba sin disponibilidad en algunas ubicaciones |
| Servidor (alternativa) | DigitalOcean Basic 2 GB | ≈ 12 USD/mes | 2 GB alcanza para correr; justo para construir las imágenes |
| Dominio | `.com` o similar | ≈ 10–20 USD/año | — |
| Certificado HTTPS | Let's Encrypt (Caddy) | 0 | Automático |
| Backups fuera del servidor | Backblaze B2 | 6,95 USD por TB/mes; los primeros 10 GB, sin coste | Un backup del MVP pesa KB–MB: en la práctica, 0 |
| IA | GPT-5.4 nano (candidato, ADR-0014) | ≈ 0,14 USD por usuario activo/mes | Supuesto de [ai-providers.md](../architecture/ai-providers.md): 100 traducciones sin caché + 20 lotes de ejercicios. La caché de traducciones y la reutilización de ejercicios lo bajan |
| IA (alternativas) | DeepSeek, Claude Haiku 5.5 | ≈ 0,06–0,14 USD por usuario activo/mes | Ver la evaluación |
| Web Push | Servicios de los navegadores | 0 | — |
| Google OAuth | Google Cloud | 0 | — |

**Total para empezar:** unos **7–14 USD/mes** de infraestructura, más **≈ 0,15 USD por usuario activo** de IA. Con 100 usuarios activos, ≈ 20–30 USD/mes. El primer cuello de botella esperable es el costo de la IA, no el servidor. Los límites de traducción por usuario (`RATE_LIMIT_TRANSLATIONS_PER_DAY`) acotan el peor caso, y `provider_usage_logs` registra el costo estimado de cada llamada.

## Dependencias de producción

| Componente | Paquetes directos | Licencias del árbol de producción |
|------------|-------------------|-----------------------------------|
| Backend | NestJS 11, Prisma 7 (+ adaptador `pg`), class-validator, helmet, nestjs-pino, google-auth-library, ajv, zod, **web-push 3.6.7** (nueva) | 300 paquetes: MIT (231), Apache-2.0, ISC, BSD, 0BSD, Unlicense; **MPL-2.0** (`web-push`), **EPL-2.0** (`elkjs`, que llega por Prisma Studio, no se usa) y PSF-2.0 (`argparse`) |
| Frontend | React 19, React Router 8, TanStack Query 5, React Hook Form, Zod, Radix Dialog | 40 paquetes: MIT y 0BSD |
| Servicio lingüístico | FastAPI, Pydantic 2, pydantic-settings, httpx2, uvicorn | MIT, BSD, Apache-2.0, PSF; **MPL-2.0** (`pathspec`) |

**Licencias:** no hay copyleft fuerte (GPL/AGPL). MPL-2.0 y EPL-2.0 son copyleft **por archivo**: solo obligan a publicar cambios hechos *a esos archivos*, y no se modifican. Nada que impida un producto cerrado o comercial.

**Seguridad:** `pnpm audit --prod` y `pip-audit` sin vulnerabilidades conocidas (2026-10-20); corren en CI.

**Mantenimiento:**

- `web-push` no publica versiones desde enero de 2024. El protocolo es estable, pero si aparece una vulnerabilidad sin arreglo, se reemplaza detrás del adaptador `PushSender` (la alternativa es implementar RFC 8291/8292 con `node:crypto`).
- **NestJS 12** está disponible: `@nestjs/*` 11 → 12 y `@nestjs/schedule` 6 → 12. Es una actualización mayor: se planifica aparte, con su ADR de versiones (ADR-0011), no dentro de esta fase.
- Frontend: actualizaciones menores pendientes (TanStack Query, React Router) y `@hookform/resolvers` 6 (mayor).
- Revisar una vez por mes con `pnpm outdated` y `pnpm audit`, y reconstruir las imágenes para tomar parches de las imágenes base.

## Fuentes de precios (consultadas el 2026-10-20)

- Hetzner: [Better Stack](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/), [costgoat](https://costgoat.com/pricing/hetzner), [AgentDeals](https://agentdeals.dev/hetzner-pricing-2026).
- DigitalOcean: [TemperStack](https://www.temperstack.com/plans/digitalocean/), [VPSBenchmarks](https://www.vpsbenchmarks.com/hosters/digitalocean/plans/std_2gb_1core).
- Backblaze B2: [Upstash](https://upstash.com/blog/backblaze-b2-pricing-explained-2026.md), [CostBench](https://costbench.com/software/cloud-infrastructure/backblaze-b2/).

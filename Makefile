# TIPI — comandos de desarrollo. Guía: docs/development/local-setup.md
#
# Cada objetivo llama a los comandos nativos de cada componente (documentados también
# para quien no use make). Los comandos de base de datos corren en el host por defecto;
# con DOCKER=1 corren dentro del contenedor `backend` (Opción A, solo Docker).
#
#   make up                     levantar todo con Docker Compose
#   make db-migrate DOCKER=1    migrar desde el contenedor backend
#   make db-reset YES=1         reiniciar la base local sin preguntar

SHELL := /bin/bash
.DEFAULT_GOAL := help

export COREPACK_ENABLE_DOWNLOAD_PROMPT := 0

COMPOSE ?= docker compose
LANGUAGE_DIR := services/language-ai

ifeq ($(DOCKER),1)
  BACKEND_PNPM := $(COMPOSE) exec -T backend pnpm
  BACKEND_PNPM_TTY := $(COMPOSE) exec backend pnpm
else
  BACKEND_PNPM := cd backend && pnpm
  BACKEND_PNPM_TTY := $(BACKEND_PNPM)
endif

ifeq ($(YES),1)
  RESET_FLAGS := --yes
endif

.PHONY: help
help: ## Lista los objetivos disponibles
	@grep -hE '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'

# --- Instalación y entorno ---------------------------------------------------

.PHONY: install
install: ## Instala dependencias de los tres componentes y genera el cliente Prisma
	cd backend && pnpm install --frozen-lockfile && pnpm db:generate
	cd frontend && pnpm install --frozen-lockfile
	cd $(LANGUAGE_DIR) && uv sync --frozen

.env:
	cp .env.example .env
	@echo "Se creó .env a partir de .env.example"

.PHONY: up
up: .env ## Levanta postgres, backend, language-ai y frontend con Docker Compose
	$(COMPOSE) up -d --build

.PHONY: down
down: ## Detiene los contenedores (conserva el volumen de datos)
	$(COMPOSE) down

.PHONY: logs
logs: ## Muestra los logs de los contenedores
	$(COMPOSE) logs -f --tail=100

.PHONY: dev
dev: .env ## Modo desarrollo sin Docker (requiere PostgreSQL en localhost:5432)
	@trap 'kill 0' INT TERM EXIT; \
	(cd $(LANGUAGE_DIR) && uv run uvicorn app.main:app --reload --port 8000) & \
	(cd backend && pnpm start:dev) & \
	(cd frontend && pnpm dev) & \
	wait

# --- Calidad -----------------------------------------------------------------

.PHONY: lint
lint: ## Lint y formato de los tres componentes
	cd backend && pnpm lint && pnpm format:check
	cd frontend && pnpm lint && pnpm format:check
	cd $(LANGUAGE_DIR) && uv run ruff check . && uv run ruff format --check .

.PHONY: format
format: ## Aplica el formato en los tres componentes
	cd backend && pnpm format
	cd frontend && pnpm format
	cd $(LANGUAGE_DIR) && uv run ruff format . && uv run ruff check --fix .

.PHONY: typecheck
typecheck: ## Verificación de tipos de los tres componentes
	cd backend && pnpm typecheck
	cd frontend && pnpm typecheck
	cd $(LANGUAGE_DIR) && uv run mypy app

.PHONY: test
test: test-backend test-backend-e2e test-language test-frontend ## Todas las suites

.PHONY: test-backend
test-backend: ## Backend: tests unitarios
	cd backend && pnpm test

.PHONY: test-backend-e2e
test-backend-e2e: ## Backend: integración contra PostgreSQL (DATABASE_URL_TEST)
	cd backend && pnpm test:e2e

.PHONY: test-language
test-language: ## Servicio lingüístico: pytest (sin tokens de IA)
	cd $(LANGUAGE_DIR) && uv run pytest

.PHONY: test-frontend
test-frontend: ## Frontend: Vitest
	cd frontend && pnpm test

.PHONY: test-e2e
test-e2e: ## E2E con Playwright: app completa, demo y Google simulado (PostgreSQL en localhost:5432)
	cd frontend && pnpm test:e2e

# --- Producción (ver docs/operations/deployment.md) --------------------------

PROD := docker compose -f compose.prod.yaml --env-file .env.prod

.PHONY: prod-up
prod-up: ## Producción: construye y levanta (migraciones incluidas) con .env.prod
	$(PROD) up -d --build

.PHONY: prod-logs
prod-logs: ## Producción: logs
	$(PROD) logs -f --tail=100

.PHONY: prod-backup
prod-backup: ## Producción: backup de PostgreSQL en BACKUP_DIR (docs/operations/backup-restore.md)
	scripts/backup.sh

.PHONY: prod-restore-check
prod-restore-check: ## Producción: prueba un backup en una base aparte: make prod-restore-check FILE=backups/x.dump
	scripts/restore.sh --check $(FILE)

.PHONY: smoke
smoke: ## Smoke test de un despliegue: make smoke URL=https://tipi.example.com
	cd frontend && SMOKE_BASE_URL=$(URL) pnpm test:smoke

# --- Base de datos (ver docs/database/migrations.md) -------------------------

.PHONY: db-migrate
db-migrate: ## Aplica migraciones pendientes (desarrollo)
	$(BACKEND_PNPM) db:migrate

.PHONY: db-migrate-new
db-migrate-new: ## Crea una migración nueva: make db-migrate-new name=<nombre>
	@test -n "$(name)" || (echo "Uso: make db-migrate-new name=<nombre_en_snake_case>" && exit 1)
	$(BACKEND_PNPM_TTY) prisma migrate dev --create-only --name $(name)

.PHONY: db-migrate-deploy
db-migrate-deploy: ## Aplica migraciones sin generar nuevas (CI, staging, producción)
	$(BACKEND_PNPM) db:migrate:deploy

.PHONY: db-status
db-status: ## Estado de las migraciones
	$(BACKEND_PNPM) db:status

.PHONY: db-seed
db-seed: ## Seeders idempotentes (referencia + validación de datos demo)
	$(BACKEND_PNPM) db:seed

.PHONY: db-reset
db-reset: ## Reinicia la base LOCAL (borra todo, migra y siembra). YES=1 para no preguntar
	$(BACKEND_PNPM_TTY) db:reset $(RESET_FLAGS)

# --- Contratos ---------------------------------------------------------------

.PHONY: contracts
contracts: ## Regenera JSON Schema interno, OpenAPI, tipos del frontend y copias derivadas
	cd $(LANGUAGE_DIR) && uv run python -m app.contracts.export
	mkdir -p backend/src/integrations/language-service/contracts
	cp $(LANGUAGE_DIR)/contracts/*.schema.json backend/src/integrations/language-service/contracts/
	cp $(LANGUAGE_DIR)/app/providers/demo_data/dictionary.en-es.json backend/prisma/seed-data/demo-dictionary.json
	cd backend && pnpm openapi:export
	cd frontend && pnpm api:types
	@echo "Listo: services/language-ai/contracts/*.schema.json (+ copia en backend), docs/architecture/openapi.json,"
	@echo "       frontend/src/lib/api/schema.d.ts y backend/prisma/seed-data/demo-dictionary.json"

.PHONY: eval-language
eval-language: ## Evalúa el proveedor LLM configurado con los casos versionados (CUESTA TOKENS)
	cd $(LANGUAGE_DIR) && uv run python -m app.evaluation

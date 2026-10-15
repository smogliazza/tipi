# TIPI — servicio lingüístico (`language-ai`)

Servicio interno **Python + FastAPI + Pydantic** que traduce y genera ejemplos, escenarios y ejercicios para practicar vocabulario. No tiene base de datos ni usuarios: lo llama únicamente el backend NestJS por la red interna.

> Estado: **sin código todavía** (Fase 0). El esqueleto con `/health` se crea en la Fase 1; las capacidades lingüísticas en la Fase 4.

- Contrato interno: [docs/architecture/language-service-contract.md](../../docs/architecture/language-service-contract.md)
- Proveedores y evaluación: [docs/architecture/ai-providers.md](../../docs/architecture/ai-providers.md)
- Modo demo: [ADR-0009](../../docs/architecture/decisions/ADR-0009-modo-demo-y-respaldo.md)
- Instrucciones para agentes: [AGENTS.md](AGENTS.md)

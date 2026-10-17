# Fixtures del contrato interno

Ejemplos reales del contrato, usados por los tests de contrato **sin tokens** de los dos lados:

- `valid/`: peticiones y respuestas que cumplen el contrato. Las respuestas `*.demo.json` salen del proveedor demo; `translation.response.live.json` es un ejemplo con métricas de uso de un proveedor real (valores ilustrativos, no medidos).
- `invalid/`: respuestas que **deben** rechazarse (cada una rompe una regla: campo vacío, enum desconocido, campo extra, falta `usage`, opciones insuficientes…).

Python valida `valid/` con los modelos Pydantic (`tests/contract/test_contracts.py`); NestJS valida `valid/` y rechaza `invalid/` con Ajv usando los `*.schema.json` exportados. Si cambia el contrato, regenerar los esquemas con `make contracts` y actualizar estas fixtures en el mismo cambio.

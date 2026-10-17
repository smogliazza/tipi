"""Exporta el contrato interno como JSON Schema (ADR-0004).

    uv run python -m app.contracts.export          # escribe contracts/*.schema.json
    uv run python -m app.contracts.export --check  # falla si están desactualizados

Los archivos generados no se editan a mano. NestJS los usa con Ajv para validar
las respuestas de este servicio.
"""

import json
import sys
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel

from app.schemas.common import ErrorResponse
from app.schemas.exercises import ExercisesRequest, ExercisesResponse
from app.schemas.scenarios import ScenarioRequest, ScenarioResponse
from app.schemas.translation import TranslationRequest, TranslationResponse

CONTRACTS_DIR = Path(__file__).resolve().parents[2] / "contracts"

SCHEMAS: dict[str, tuple[type[BaseModel], Literal["validation", "serialization"]]] = {
    "translation.request": (TranslationRequest, "validation"),
    "translation.response": (TranslationResponse, "serialization"),
    "scenarios.request": (ScenarioRequest, "validation"),
    "scenarios.response": (ScenarioResponse, "serialization"),
    "exercises.request": (ExercisesRequest, "validation"),
    "exercises.response": (ExercisesResponse, "serialization"),
    "error": (ErrorResponse, "serialization"),
}


def _close_objects(node: Any) -> None:
    """Las respuestas no admiten campos que el contrato no define."""
    if isinstance(node, dict):
        if node.get("type") == "object" and "properties" in node:
            node.setdefault("additionalProperties", False)
        for key, value in node.items():
            if key in ("properties", "$defs"):
                for sub in value.values():
                    _close_objects(sub)
            else:
                _close_objects(value)
    elif isinstance(node, list):
        for item in node:
            _close_objects(item)


def build(name: str) -> dict[str, Any]:
    model, mode = SCHEMAS[name]
    schema = model.model_json_schema(mode=mode)
    _close_objects(schema)
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": f"https://tipi.local/contracts/{name}.schema.json",
        "$comment": "Generado por `uv run python -m app.contracts.export`. No editar a mano.",
        **schema,
    }


def render(name: str) -> str:
    return json.dumps(build(name), ensure_ascii=False, indent=2) + "\n"


def main(argv: list[str]) -> int:
    check = "--check" in argv
    CONTRACTS_DIR.mkdir(exist_ok=True)
    stale: list[str] = []
    for name in SCHEMAS:
        path = CONTRACTS_DIR / f"{name}.schema.json"
        content = render(name)
        if check:
            if not path.is_file() or path.read_text(encoding="utf-8") != content:
                stale.append(path.name)
        else:
            path.write_text(content, encoding="utf-8")
    if stale:
        print("JSON Schema desactualizado (ejecutá `make contracts`): " + ", ".join(stale))
        return 1
    if not check:
        print(f"{len(SCHEMAS)} esquemas escritos en {CONTRACTS_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

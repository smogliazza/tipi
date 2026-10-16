"""Los JSON Schema exportados están al día y las fixtures cumplen el contrato."""

import json
from pathlib import Path

import pytest
from pydantic import BaseModel

from app.contracts.export import CONTRACTS_DIR, SCHEMAS, main
from app.schemas.common import ErrorResponse
from app.schemas.exercises import ExercisesRequest, ExercisesResponse
from app.schemas.scenarios import ScenarioRequest, ScenarioResponse
from app.schemas.translation import TranslationRequest, TranslationResponse

FIXTURES = CONTRACTS_DIR / "fixtures"
MODELS: dict[str, type[BaseModel]] = {
    "translation.request": TranslationRequest,
    "translation.response": TranslationResponse,
    "scenarios.request": ScenarioRequest,
    "scenarios.response": ScenarioResponse,
    "exercises.request": ExercisesRequest,
    "exercises.response": ExercisesResponse,
    "error": ErrorResponse,
}


def model_for(path: Path) -> type[BaseModel]:
    parts = path.stem.split(".")
    key = parts[0] if parts[0] == "error" else ".".join(parts[:2])
    return MODELS[key]


def test_exported_schemas_are_up_to_date() -> None:
    assert main(["--check"]) == 0, "ejecutá `make contracts`"


def test_every_schema_is_exported() -> None:
    assert {
        p.name.removesuffix(".schema.json") for p in CONTRACTS_DIR.glob("*.schema.json")
    } == set(SCHEMAS)


@pytest.mark.parametrize("path", sorted((FIXTURES / "valid").glob("*.json")), ids=lambda p: p.name)
def test_valid_fixtures(path: Path) -> None:
    model = model_for(path)
    payload = json.loads(path.read_text(encoding="utf-8"))
    parsed = model.model_validate(payload)
    # Ida y vuelta sin pérdidas: la fixture tiene exactamente los campos del contrato.
    assert parsed.model_dump(mode="json") == payload


def test_there_are_invalid_fixtures_for_nestjs() -> None:
    assert len(list((FIXTURES / "invalid").glob("*.json"))) >= 5

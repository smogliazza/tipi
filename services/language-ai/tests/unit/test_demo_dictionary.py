"""Reglas mínimas del diccionario demo (docs/database/schema.md, formato exercise-v1).

Es contenido visible para usuarios; estas comprobaciones evitan errores de forma.
La validación con modelos Pydantic llega en la Fase 4.
"""

import json
from pathlib import Path
from typing import Any

import pytest

DICTIONARY_PATH = Path(__file__).parents[2] / "app/providers/demo_data/dictionary.en-es.json"
PARTS_OF_SPEECH = {
    "noun", "verb", "adjective", "adverb", "pronoun", "preposition",
    "conjunction", "interjection", "determiner", "phrase", "idiom", "other",
}  # fmt: skip
REGISTERS = {"neutral", "formal", "informal", "colloquial", "slang", "technical"}


def load() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(DICTIONARY_PATH.read_text(encoding="utf-8"))
    return data


ENTRIES = load()["entries"]


def test_header() -> None:
    data = load()
    assert data["schema_version"] == "demo-dictionary-v1"
    assert (data["source_language"], data["target_language"]) == ("en", "es")
    assert 20 <= len(ENTRIES) <= 30


def test_terms_are_unique() -> None:
    terms = [entry["term"].lower() for entry in ENTRIES]
    assert len(terms) == len(set(terms))


@pytest.mark.parametrize("entry", ENTRIES, ids=lambda e: e["term"])
def test_entry_shape(entry: dict[str, Any]) -> None:
    assert 0 < len(entry["term"]) <= 200
    assert 0 < len(entry["primary_translation"]) <= 300
    assert entry["part_of_speech"] in PARTS_OF_SPEECH
    assert entry["register"] in REGISTERS
    assert len(entry["senses"]) <= 8
    for sense in entry["senses"]:
        assert 1 <= len(sense["meaning"]) <= 120
        assert sense.get("part_of_speech", "noun") in PARTS_OF_SPEECH
        assert sense.get("register", "neutral") in REGISTERS
        assert len(sense.get("note", "")) <= 200
    assert 2 <= len(entry["examples"]) <= 3
    for example in entry["examples"]:
        assert 0 < len(example["sentence"]) <= 400
        assert 0 < len(example["translation"]) <= 400


@pytest.mark.parametrize("entry", ENTRIES, ids=lambda e: e["term"])
def test_exercises(entry: dict[str, Any]) -> None:
    assert entry["exercises"], "cada entrada trae al menos un ejercicio"
    for exercise in entry["exercises"]:
        prompt, solution = exercise["prompt"], exercise["solution"]
        assert prompt["instruction"]
        assert 0 < len(exercise["explanation"]) <= 500
        assert 1 <= exercise["difficulty"] <= 5
        if exercise["type"] in ("multiple_choice", "meaning_in_context"):
            ids = [option["id"] for option in prompt["options"]]
            assert 3 <= len(ids) <= 4
            assert len(ids) == len(set(ids))
            assert ids.count(solution["correct_option_id"]) == 1
        elif exercise["type"] == "cloze":
            assert "____" in prompt["context"]
            assert 1 <= len(solution["accepted_answers"]) <= 5
            assert solution["case_sensitive"] is False
        else:
            pytest.fail(f"tipo inesperado: {exercise['type']}")

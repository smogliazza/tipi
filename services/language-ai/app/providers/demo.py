"""Proveedores `demo`: responden desde el diccionario demo revisado a mano (ADR-0009).

Nunca inventan contenido: fuera del diccionario responden `demo_term_not_available`
con sugerencias. Toda respuesta lleva `mode: "demo"` y `provider: "demo"`.
"""

import json
import re
import time
from functools import cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, TypeAdapter

from app.errors import ServiceError
from app.pipelines.generate import Budget
from app.pipelines.quality import (
    clean_definition,
    clean_translation_definitions,
    contains_form,
    find_span,
    fold,
)
from app.providers.base import ProviderOutput
from app.schemas.common import OutputModel, PartOfSpeech, Register, Usage
from app.schemas.exercises import (
    Exercise,
    ExerciseBatchData,
    ExerciseItemResult,
    ExercisesRequest,
    ItemError,
    RecallExercise,
    RecallPrompt,
    RecallSolution,
)
from app.schemas.scenarios import Scenario, ScenarioData, ScenarioRequest, TargetSpan
from app.schemas.translation import Example, Sense, TranslationData, TranslationRequest

DICTIONARY_PATH = Path(__file__).parent / "demo_data" / "dictionary.en-es.json"
LEARNING, NATIVE = "en", "es"
_SUGGESTIONS = 8
_SPACES = re.compile(r"\s+")


class DemoEntry(OutputModel):
    term: str
    primary_translation: str
    definition: str | None = None
    part_of_speech: PartOfSpeech
    register_: Register = Field(alias="register")
    senses: list[Sense] = Field(max_length=8)
    examples: list[Example] = Field(min_length=1, max_length=3)
    exercises: list[Exercise] = Field(min_length=1)


class DemoDictionary(OutputModel):
    schema_version: str
    source_language: str
    target_language: str
    entries: Annotated[list[DemoEntry], Field(min_length=1)]


@cache
def load_dictionary() -> DemoDictionary:
    raw = json.loads(DICTIONARY_PATH.read_text(encoding="utf-8"))
    return TypeAdapter(DemoDictionary).validate_python(raw)


def _key(text: str) -> str:
    return _SPACES.sub(" ", fold(text).strip())


def _usage(started: float) -> Usage:
    return Usage(
        provider="demo",
        model=None,
        prompt_version=None,
        attempts=1,
        latency_ms=round((time.monotonic() - started) * 1000),
        input_tokens=None,
        output_tokens=None,
        estimated_cost_usd=None,
    )


def _not_available(suggestions: list[str]) -> ServiceError:
    return ServiceError("demo_term_not_available", suggestions=suggestions[:_SUGGESTIONS])


def _find(term: str) -> DemoEntry | None:
    key = _key(term)
    return next((e for e in load_dictionary().entries if _key(e.term) == key), None)


class DemoTranslationProvider:
    name = "demo"

    async def translate(
        self, req: TranslationRequest, budget: Budget
    ) -> ProviderOutput[TranslationData]:
        started = time.monotonic()
        entries = load_dictionary().entries
        pair = (req.source_language, req.target_language)
        key = _key(req.text)
        if pair == (LEARNING, NATIVE):
            entry = _find(req.text)
            if entry is None:
                raise _not_available([e.term for e in entries])
            primary, senses = entry.primary_translation, entry.senses[: req.max_senses]
            examples_in_source = req.examples_language == LEARNING
        elif pair == (NATIVE, LEARNING):
            entry = next((e for e in entries if _key(e.primary_translation) == key), None)
            if entry is None:
                raise _not_available([e.primary_translation for e in entries])
            # Los sentidos del diccionario están en español: no aplican en esta dirección.
            primary, senses = entry.term, []
            examples_in_source = req.examples_language == NATIVE
        else:
            raise ServiceError(
                "demo_term_not_available",
                "The demo dictionary only covers en <-> es.",
                suggestions=[],
            )

        # Los ejemplos del diccionario están en inglés con traducción al español.
        examples = [
            ex
            if req.examples_language == LEARNING
            else Example(sentence=ex.translation, translation=ex.sentence)
            for ex in entry.examples
        ]
        expected = req.text if examples_in_source else primary
        examples = [ex for ex in examples if contains_form(ex.sentence, expected)]
        if pair == (NATIVE, LEARNING):
            # Preferir ejemplos del sentido buscado («ladrar», no «corteza»).
            same_sense = [
                ex
                for ex in examples
                if contains_form(ex.sentence if examples_in_source else ex.translation, req.text)
            ]
            examples = same_sense or examples
        data = TranslationData(
            source_text=req.text,
            source_language=req.source_language,
            target_language=req.target_language,
            primary_translation=primary,
            # Definición del término en inglés, sentido principal (en las dos direcciones).
            definition=entry.definition,
            part_of_speech=entry.part_of_speech,
            register=entry.register_,
            senses=senses,
            examples=examples[: req.max_examples],
        )
        return ProviderOutput(
            data=clean_translation_definitions(req, data), mode="demo", usage=_usage(started)
        )


def _definition_for(entry: DemoEntry, meaning: str) -> str | None:
    """La definición revisada del sentido guardado (principal u otro), si coincide."""
    if _key(entry.primary_translation) == _key(meaning):
        return entry.definition
    sense = next((s for s in entry.senses if _key(s.meaning) == _key(meaning)), None)
    return sense.definition if sense else None


class DemoContentProvider:
    name = "demo"

    def _check_pair(self, learning: str, native: str) -> None:
        if (learning, native) != (LEARNING, NATIVE):
            raise ServiceError(
                "demo_term_not_available",
                "The demo dictionary only covers learning en with native es.",
                suggestions=[],
            )

    async def generate_scenarios(
        self, req: ScenarioRequest, budget: Budget
    ) -> ProviderOutput[ScenarioData]:
        """Escenarios a partir de los ejemplos revisados del diccionario (no se generan)."""
        started = time.monotonic()
        self._check_pair(req.learning_language, req.native_language)
        entry = _find(req.term)
        if entry is None:
            raise _not_available([e.term for e in load_dictionary().entries])
        scenarios: list[Scenario] = []
        for example in entry.examples:
            span = find_span(example.sentence, entry.term)
            if span is None or not 20 <= len(example.sentence) <= req.max_text_chars:
                continue
            scenarios.append(
                Scenario(
                    situation_type=req.situation_types[len(scenarios) % len(req.situation_types)],
                    level=None,
                    title=f"Ejemplo con «{entry.term}»",
                    text=example.sentence,
                    translation=example.translation,
                    target_span=TargetSpan(start=span[0], end=span[1]),
                    communicative_goal=None,
                )
            )
            if len(scenarios) == req.count:
                break
        if not scenarios:
            raise _not_available([])
        return ProviderOutput(
            data=ScenarioData(scenarios=scenarios), mode="demo", usage=_usage(started)
        )

    async def generate_exercises(
        self, req: ExercisesRequest, budget: Budget
    ) -> ProviderOutput[ExerciseBatchData]:
        started = time.monotonic()
        self._check_pair(req.learning_language, req.native_language)
        results: list[ExerciseItemResult] = []
        for item in req.items:
            entry = _find(item.term)
            exercises: list[Exercise] = []
            if entry is not None:
                by_type = {e.type: e for e in entry.exercises}
                for exercise_type in item.exercise_types:
                    if exercise_type == "recall":
                        exercises.append(_recall(item.term, item.meaning))
                    elif exercise_type in by_type:
                        exercises.append(by_type[exercise_type])
            errors = (
                []
                if exercises
                else [
                    ItemError(code="demo_term_not_available", message="Not in the demo dictionary.")
                ]
            )
            definition = (
                clean_definition(_definition_for(entry, item.meaning), item.term)
                if entry is not None and item.want_definition
                else None
            )
            results.append(
                ExerciseItemResult(
                    ref=item.ref, exercises=exercises, definition=definition, errors=errors
                )
            )
        return ProviderOutput(
            data=ExerciseBatchData(items=results), mode="demo", usage=_usage(started)
        )


def _recall(term: str, meaning: str) -> RecallExercise:
    return RecallExercise(
        type="recall",
        prompt=RecallPrompt(instruction="¿Te acordás qué significa?", term=term),
        solution=RecallSolution(expected_meaning=meaning),
        explanation=f"«{term}» significa «{meaning}».",
        difficulty=1,
    )

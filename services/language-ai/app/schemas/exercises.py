"""`POST /internal/v1/exercises` — esquema `exercise-v1` (docs/database/schema.md)."""

from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from app.schemas.common import (
    CefrLevel,
    ErrorCodeLiteral,
    ExerciseType,
    LanguageCode,
    Mode,
    NonBlank,
    OutputModel,
    RequestId,
    RequestModel,
    Usage,
)
from app.schemas.scenarios import TargetSpan
from app.schemas.translation import Definition

EXERCISE_SCHEMA_VERSION = "exercise-v1"
CLOZE_GAP = "____"

Short = Annotated[str, NonBlank, Field(max_length=200)]


class ScenarioRef(RequestModel):
    text: Annotated[str, NonBlank, Field(min_length=20, max_length=600)]
    target_span: TargetSpan


class ExerciseItemRequest(RequestModel):
    ref: Annotated[str, Field(min_length=1, max_length=64)]
    term: Annotated[str, NonBlank, Field(max_length=200)]
    meaning: Annotated[str, NonBlank, Field(max_length=300)]
    known_senses: list[Annotated[str, NonBlank, Field(max_length=120)]] = Field(
        default_factory=list, max_length=8
    )
    examples: list[Annotated[str, NonBlank, Field(max_length=400)]] = Field(
        default_factory=list, max_length=3
    )
    scenario: ScenarioRef | None = None
    exercise_types: list[ExerciseType] = Field(min_length=1, max_length=4)
    want_definition: bool = Field(
        default=False,
        description="Pedir también la definición de `term` en el sentido de `meaning` (PRD-03).",
    )

    @model_validator(mode="after")
    def unique_types(self) -> Self:
        if len(set(self.exercise_types)) != len(self.exercise_types):
            raise ValueError("exercise_types must be unique")
        return self


class ExercisesRequest(RequestModel):
    request_id: RequestId
    learning_language: LanguageCode
    native_language: LanguageCode
    learner_level: CefrLevel | None = None
    items: list[ExerciseItemRequest] = Field(min_length=1, max_length=10)

    @model_validator(mode="after")
    def unique_refs(self) -> Self:
        refs = [item.ref for item in self.items]
        if len(set(refs)) != len(refs):
            raise ValueError("item refs must be unique")
        if self.learning_language == self.native_language:
            raise ValueError("learning_language and native_language must differ")
        return self


class Option(OutputModel):
    id: Literal["a", "b", "c", "d"]
    text: Annotated[str, NonBlank, Field(max_length=120)]


class ChoicePrompt(OutputModel):
    instruction: Short
    context: Annotated[str, NonBlank, Field(max_length=600)]
    options: list[Option] = Field(min_length=3, max_length=4)


class ChoiceSolution(OutputModel):
    correct_option_id: Literal["a", "b", "c", "d"]


class ChoiceExercise(OutputModel):
    type: Literal["multiple_choice", "meaning_in_context"]
    prompt: ChoicePrompt
    solution: ChoiceSolution
    explanation: Annotated[str, NonBlank, Field(max_length=500)]
    difficulty: int = Field(ge=1, le=5)


class ClozePrompt(OutputModel):
    instruction: Short
    context: Annotated[str, NonBlank, Field(max_length=600)]
    hint: Annotated[str, Field(max_length=120)] | None = None


class ClozeSolution(OutputModel):
    accepted_answers: list[Annotated[str, NonBlank, Field(max_length=200)]] = Field(
        min_length=1, max_length=5
    )
    case_sensitive: Literal[False] = False


class ClozeExercise(OutputModel):
    type: Literal["cloze"]
    prompt: ClozePrompt
    solution: ClozeSolution
    explanation: Annotated[str, NonBlank, Field(max_length=500)]
    difficulty: int = Field(ge=1, le=5)


class RecallPrompt(OutputModel):
    instruction: Short
    term: Annotated[str, NonBlank, Field(max_length=200)]


class RecallSolution(OutputModel):
    expected_meaning: Annotated[str, NonBlank, Field(max_length=300)]


class RecallExercise(OutputModel):
    type: Literal["recall"]
    prompt: RecallPrompt
    solution: RecallSolution
    explanation: Annotated[str, NonBlank, Field(max_length=500)]
    difficulty: int = Field(ge=1, le=5)


Exercise = Annotated[ChoiceExercise | ClozeExercise | RecallExercise, Field(discriminator="type")]


class ItemError(OutputModel):
    code: ErrorCodeLiteral
    message: str


class ExerciseItemResult(OutputModel):
    ref: str
    exercises: list[Exercise] = Field(max_length=4)
    definition: Definition = None
    errors: list[ItemError] = Field(default_factory=list)


class ExerciseBatchData(OutputModel):
    items: list[ExerciseItemResult] = Field(max_length=10)


class ExercisesResponse(OutputModel):
    schema_version: Literal["exercise-v1"]
    mode: Mode
    data: ExerciseBatchData
    usage: Usage


# --- Lo que se le pide al LLM -------------------------------------------------


class GeneratedItem(OutputModel):
    ref: str
    exercises: list[Exercise] = Field(min_length=1, max_length=4)
    definition: Definition = None


class GeneratedBatch(OutputModel):
    items: list[GeneratedItem] = Field(max_length=10)

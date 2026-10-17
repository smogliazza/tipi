"""`POST /internal/v1/scenarios` — esquema `scenario-v1`."""

from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from app.schemas.common import (
    CefrLevel,
    LanguageCode,
    Mode,
    NonBlank,
    OutputModel,
    RequestId,
    RequestModel,
    SituationType,
    Usage,
)

SCENARIO_SCHEMA_VERSION = "scenario-v1"

Sense = Annotated[str, NonBlank, Field(max_length=120)]


class ScenarioRequest(RequestModel):
    request_id: RequestId
    term: Annotated[str, NonBlank, Field(max_length=200)]
    meaning: Annotated[str, NonBlank, Field(max_length=300)]
    learning_language: LanguageCode
    native_language: LanguageCode
    known_senses: list[Sense] = Field(default_factory=list, max_length=8)
    target_sense: Sense | None = None
    learner_level: CefrLevel | None = None
    situation_types: list[SituationType] = Field(min_length=1, max_length=8)
    count: int = Field(default=1, ge=1, le=5)
    max_text_chars: int = Field(default=400, ge=80, le=600)

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.learning_language == self.native_language:
            raise ValueError("learning_language and native_language must differ")
        if len(set(self.situation_types)) != len(self.situation_types):
            raise ValueError("situation_types must be unique")
        return self


class TargetSpan(OutputModel):
    start: int = Field(ge=0)
    end: int = Field(gt=0)


class Scenario(OutputModel):
    situation_type: SituationType
    level: CefrLevel | None = None
    title: Annotated[str, NonBlank, Field(max_length=120)]
    text: Annotated[str, NonBlank, Field(min_length=20, max_length=600)]
    translation: Annotated[str, NonBlank, Field(min_length=20, max_length=700)]
    target_span: TargetSpan
    communicative_goal: Annotated[str, Field(max_length=160)] | None = None


class ScenarioData(OutputModel):
    scenarios: list[Scenario] = Field(min_length=1, max_length=5)


class ScenarioResponse(OutputModel):
    schema_version: Literal["scenario-v1"]
    mode: Mode
    data: ScenarioData
    usage: Usage


# --- Lo que se le pide al LLM -------------------------------------------------
# Los modelos no cuentan caracteres bien: se pide la forma exacta del término tal
# como aparece en el texto y el servicio calcula `target_span`.


class GeneratedScenario(OutputModel):
    situation_type: SituationType
    level: CefrLevel | None = None
    title: Annotated[str, NonBlank, Field(max_length=120)]
    text: Annotated[str, NonBlank, Field(min_length=20, max_length=600)]
    translation: Annotated[str, NonBlank, Field(min_length=20, max_length=700)]
    target_form: Annotated[str, NonBlank, Field(max_length=200)]
    communicative_goal: Annotated[str, Field(max_length=160)] | None = None


class GeneratedScenarios(OutputModel):
    scenarios: list[GeneratedScenario] = Field(min_length=1, max_length=5)

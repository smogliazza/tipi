"""`POST /internal/v1/translations` — esquema `translation-v1`."""

from typing import Annotated, Literal, Self

from pydantic import Field, model_validator

from app.schemas.common import (
    CefrLevel,
    LanguageCode,
    Mode,
    NonBlank,
    OutputModel,
    PartOfSpeech,
    Register,
    RequestId,
    RequestModel,
    Usage,
)

TRANSLATION_SCHEMA_VERSION = "translation-v1"

Definition = Annotated[
    str | None,
    Field(
        default=None,
        max_length=300,
        description=(
            "Definición breve en el idioma que se aprende, sin la palabra (PRD-03). "
            "`null` si no hay una que pase las reglas de calidad."
        ),
    ),
]


class TranslationRequest(RequestModel):
    request_id: RequestId
    text: Annotated[str, NonBlank, Field(max_length=200)]
    source_language: LanguageCode
    target_language: LanguageCode
    max_senses: int = Field(default=4, ge=0, le=8)
    max_examples: int = Field(default=3, ge=0, le=3)
    examples_language: LanguageCode = Field(
        description="Idioma que aprende la persona usuaria; lo decide NestJS."
    )
    learner_level: CefrLevel | None = None

    @model_validator(mode="after")
    def check_languages(self) -> Self:
        if self.source_language == self.target_language:
            raise ValueError("source_language and target_language must differ")
        if self.examples_language not in (self.source_language, self.target_language):
            raise ValueError("examples_language must be source_language or target_language")
        return self


class Sense(OutputModel):
    meaning: Annotated[str, NonBlank, Field(max_length=120)]
    part_of_speech: PartOfSpeech | None = None
    register_: Register | None = Field(default=None, alias="register")
    note: Annotated[str, Field(max_length=200)] | None = None
    definition: Definition = None


class Example(OutputModel):
    sentence: Annotated[str, NonBlank, Field(max_length=400)]
    translation: Annotated[str, NonBlank, Field(max_length=400)]


class TranslationContent(OutputModel):
    """Lo que genera el proveedor. El servicio agrega el eco de la petición."""

    primary_translation: Annotated[str, NonBlank, Field(max_length=300)]
    definition: Definition = None
    part_of_speech: PartOfSpeech | None = None
    register_: Register | None = Field(default=None, alias="register")
    senses: list[Sense] = Field(default_factory=list, max_length=8)
    examples: list[Example] = Field(default_factory=list, max_length=3)


class TranslationData(TranslationContent):
    source_text: str
    source_language: LanguageCode
    target_language: LanguageCode


class TranslationResponse(OutputModel):
    schema_version: Literal["translation-v1"]
    mode: Mode
    data: TranslationData
    usage: Usage

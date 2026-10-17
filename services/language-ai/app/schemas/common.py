"""Tipos compartidos del contrato interno.

Los modelos de este paquete son la fuente de verdad del contrato: se exportan como
JSON Schema a `contracts/` con `uv run python -m app.contracts.export` (ADR-0004).
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

LanguageCode = Annotated[str, StringConstraints(pattern=r"^[a-z]{2,3}(-[A-Z]{2})?$")]
RequestId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
# Al menos un carácter que no sea espacio; sin espacios al principio ni al final.
NonBlank = StringConstraints(strip_whitespace=True, min_length=1)

PartOfSpeech = Literal[
    "noun",
    "verb",
    "adjective",
    "adverb",
    "pronoun",
    "preposition",
    "conjunction",
    "interjection",
    "determiner",
    "phrase",
    "idiom",
    "other",
]
Register = Literal["neutral", "formal", "informal", "colloquial", "slang", "technical"]
CefrLevel = Literal["A1", "A2", "B1", "B2", "C1", "C2"]
SituationType = Literal[
    "daily_life", "work", "study", "travel", "shopping", "social", "health", "media"
]
ExerciseType = Literal["multiple_choice", "cloze", "meaning_in_context", "recall"]
Mode = Literal["live", "demo"]


class RequestModel(BaseModel):
    """Peticiones de NestJS: campos desconocidos → 400 (el contrato es estricto)."""

    model_config = ConfigDict(extra="forbid")


class OutputModel(BaseModel):
    """Datos de respuesta. Al validar salidas de un proveedor, los campos extra se descartan.

    Al serializar se emiten todos los campos (también los `null`), y el JSON Schema
    exportado los marca como obligatorios. Un campo puede tener alias cuando su nombre
    choca con un atributo de Pydantic (`register` → `register_`).
    """

    model_config = ConfigDict(
        extra="ignore",
        json_schema_serialization_defaults_required=True,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,
    )


class Usage(OutputModel):
    provider: str = Field(
        description="`demo` o la etiqueta del proveedor LLM (`LLM_PROVIDER_LABEL`)."
    )
    model: str | None
    prompt_version: str | None = Field(description="Por ejemplo `translate/v1`.")
    attempts: int = Field(ge=0, le=3)
    latency_ms: int = Field(ge=0)
    input_tokens: int | None = Field(ge=0)
    output_tokens: int | None = Field(ge=0)
    estimated_cost_usd: float | None = Field(
        ge=0, description="Con precios configurados; `null` si no se configuraron."
    )


ErrorCodeLiteral = Literal[
    "invalid_request",
    "unauthorized",
    "not_found",
    "demo_term_not_available",
    "generation_failed_validation",
    "provider_rate_limited",
    "provider_error",
    "provider_timeout",
]


class ErrorBody(OutputModel):
    code: ErrorCodeLiteral
    message: str
    retryable: bool
    suggestions: list[str] | None = Field(
        default=None, description="Solo en `demo_term_not_available`: términos disponibles."
    )


class ErrorResponse(OutputModel):
    error: ErrorBody

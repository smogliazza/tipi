"""Carga y validación de variables de entorno.

El servicio se niega a arrancar si falta una variable obligatoria o si la
configuración de proveedores es incoherente (ver
docs/operations/environment-variables.md). Nunca cae silenciosamente al modo demo.
"""

from functools import lru_cache
from typing import Literal, Self

from pydantic import Field, SecretStr, ValidationError, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.prompts import prompt_path

AppEnv = Literal["development", "test", "production"]
TranslationProviderName = Literal["demo", "llm"]
ContentProviderName = Literal["demo", "llm"]
LogLevel = Literal["debug", "info", "warn", "error"]

MIN_TOKEN_LENGTH = 32


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        # `LLM_API_KEY=` en el .env equivale a no definirla.
        env_ignore_empty=True,
    )

    app_env: AppEnv
    internal_service_token: SecretStr
    translation_provider: TranslationProviderName = "demo"
    content_provider: ContentProviderName = "demo"
    llm_base_url: str | None = None
    llm_api_key: SecretStr | None = None
    llm_model: str | None = None
    # Cómo pedir JSON al proveedor (ADR-0015): json_schema | json_object | prompt.
    llm_structured_output: Literal["json_schema", "json_object", "prompt"] = "json_schema"
    # Nombre del proveedor en `usage.provider`, la caché y las métricas (p. ej. `deepseek`,
    # `self_hosted`). Cambiarlo separa la caché del proveedor anterior.
    llm_provider_label: str = Field(default="openai_compatible", pattern=r"^[a-z0-9_]{1,40}$")
    # `reasoning_effort` que se envía al proveedor (sin definir: no se envía). Con modelos
    # que "piensan" antes de responder (Qwen3, GPT-5), `none`/`minimal`/`low` bajan mucho
    # la latencia. Cada proveedor acepta su propio subconjunto de valores.
    llm_reasoning_effort: Literal["none", "minimal", "low", "medium", "high"] | None = None
    llm_timeout_s: float = Field(default=12, gt=0, le=120)
    llm_price_input_per_mtok: float | None = Field(default=None, ge=0)
    llm_price_output_per_mtok: float | None = Field(default=None, ge=0)
    generation_max_retries: int = Field(default=1, ge=0, le=2)
    prompt_version_translate: str = Field(default="v2", pattern=r"^v[0-9]{1,3}$")
    prompt_version_scenarios: str = Field(default="v1", pattern=r"^v[0-9]{1,3}$")
    prompt_version_exercises: str = Field(default="v3", pattern=r"^v[0-9]{1,3}$")
    log_level: LogLevel = "info"

    @field_validator("internal_service_token")
    @classmethod
    def check_token_length(cls, value: SecretStr) -> SecretStr:
        if len(value.get_secret_value()) < MIN_TOKEN_LENGTH:
            raise ValueError(f"debe tener al menos {MIN_TOKEN_LENGTH} caracteres")
        return value

    @model_validator(mode="after")
    def check_providers(self) -> Self:
        uses_llm = "llm" in (self.translation_provider, self.content_provider)
        if uses_llm and (not self.llm_base_url or not self.llm_model):
            raise ValueError(
                "TRANSLATION_PROVIDER o CONTENT_PROVIDER valen 'llm' pero faltan "
                "LLM_BASE_URL o LLM_MODEL"
            )
        if self.llm_provider_label == "demo":
            # `demo` identifica al diccionario demo en la caché y en la interfaz.
            raise ValueError("LLM_PROVIDER_LABEL no puede ser 'demo'")
        for task, version in (
            ("translate", self.prompt_version_translate),
            ("scenarios", self.prompt_version_scenarios),
            ("exercises", self.prompt_version_exercises),
        ):
            if not prompt_path(task, version).is_file():
                raise ValueError(f"no existe el prompt {task}/{version}")
        return self

    @property
    def mode(self) -> Literal["demo", "live"]:
        """`demo` si algún proveedor configurado es el demo."""
        if self.translation_provider == "demo" or self.content_provider == "demo":
            return "demo"
        return "live"


class InvalidSettingsError(Exception):
    """Configuración inválida. El mensaje nombra las variables, nunca sus valores."""

    def __init__(self, error: ValidationError) -> None:
        lines = []
        for issue in error.errors(include_input=False, include_url=False):
            name = ".".join(str(part) for part in issue["loc"]).upper() or "(general)"
            message = issue["msg"].removeprefix("Value error, ")
            lines.append(f"  - {name}: {message}")
        super().__init__(
            "Configuración inválida. Revisá las variables de entorno:\n" + "\n".join(lines)
        )


@lru_cache
def get_settings() -> Settings:
    try:
        return Settings()  # los valores vienen del entorno
    except ValidationError as error:
        raise InvalidSettingsError(error) from None

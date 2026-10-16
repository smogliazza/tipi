"""Errores tipados del contrato interno (docs/architecture/language-service-contract.md)."""

from typing import Literal

ErrorCode = Literal[
    "invalid_request",
    "unauthorized",
    "not_found",
    "demo_term_not_available",
    "generation_failed_validation",
    "provider_rate_limited",
    "provider_error",
    "provider_timeout",
]

STATUS_BY_CODE: dict[str, int] = {
    "invalid_request": 400,
    "unauthorized": 401,
    "not_found": 404,
    "demo_term_not_available": 422,
    "generation_failed_validation": 422,
    "provider_rate_limited": 429,
    "provider_error": 502,
    "provider_timeout": 504,
}

RETRYABLE: frozenset[str] = frozenset(
    {"provider_rate_limited", "provider_error", "provider_timeout"}
)

DEFAULT_MESSAGES: dict[str, str] = {
    "demo_term_not_available": "The demo dictionary does not include this term.",
    "generation_failed_validation": "The provider output did not pass validation.",
    "provider_rate_limited": "The provider rate limit was reached.",
    "provider_error": "The provider returned an error.",
    "provider_timeout": "The provider did not respond in time.",
}


class ServiceError(Exception):
    """Error que se devuelve con el sobre `{"error": {...}}`.

    El mensaje es técnico, en inglés y nunca incluye texto de la persona usuaria ni
    respuestas del proveedor: NestJS lo registra y muestra su propio mensaje.
    """

    def __init__(
        self,
        code: ErrorCode,
        message: str | None = None,
        *,
        retryable: bool | None = None,
        suggestions: list[str] | None = None,
    ) -> None:
        self.code = code
        self.message = message or DEFAULT_MESSAGES.get(code, code)
        self.retryable = code in RETRYABLE if retryable is None else retryable
        self.suggestions = suggestions
        super().__init__(self.message)

    @property
    def status_code(self) -> int:
        return STATUS_BY_CODE[self.code]

    def body(self) -> dict[str, object]:
        return {
            "error": {
                "code": self.code,
                "message": self.message,
                "retryable": self.retryable,
                "suggestions": self.suggestions,
            }
        }

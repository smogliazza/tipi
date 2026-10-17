"""Generación estructurada con validación y regeneración acotada.

Un intento = una llamada al LLM. Si la salida no es JSON, no cumple el esquema o no
pasa las reglas de calidad, se regenera (hasta `GENERATION_MAX_RETRIES` veces) con la
lista de problemas como retroalimentación. Errores del proveedor (timeout, 429, 5xx)
**no** se reintentan acá: los decide NestJS, que conoce su propio presupuesto.
"""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel, ValidationError

from app.errors import ServiceError
from app.llm.client import LLMClient, parse_json, strict_json_schema
from app.prompts import Prompt

logger = logging.getLogger("tipi.language_ai.generate")

# Margen para responder antes de que venza el plazo de NestJS.
_DEADLINE_MARGIN_S = 0.3
# No se empieza un intento con menos tiempo que esto.
_MIN_ATTEMPT_S = 1.0


@dataclass
class Budget:
    """Plazo de la petición (cabecera `X-Deadline-Ms`) y timeout por llamada."""

    per_call_s: float
    deadline: float | None = None  # time.monotonic()

    def next_timeout(self) -> float | None:
        if self.deadline is None:
            return self.per_call_s
        remaining = self.deadline - time.monotonic() - _DEADLINE_MARGIN_S
        if remaining < _MIN_ATTEMPT_S:
            return None
        return min(self.per_call_s, remaining)


@dataclass
class Accounting:
    attempts: int = 0
    input_tokens: int | None = None
    output_tokens: int | None = None
    model: str | None = None
    started: float = field(default_factory=time.monotonic)

    def add(self, input_tokens: int | None, output_tokens: int | None) -> None:
        if input_tokens is not None:
            self.input_tokens = (self.input_tokens or 0) + input_tokens
        if output_tokens is not None:
            self.output_tokens = (self.output_tokens or 0) + output_tokens

    @property
    def latency_ms(self) -> int:
        return round((time.monotonic() - self.started) * 1000)


async def generate[M: BaseModel, R](
    *,
    client: LLMClient,
    prompt: Prompt,
    payload: dict[str, Any],
    output_model: type[M],
    finish: Callable[[M], tuple[R | None, list[str]]],
    max_retries: int,
    budget: Budget,
    accounting: Accounting,
    initial_feedback: list[str] | None = None,
) -> tuple[R | None, list[str]]:
    """Devuelve `(resultado, problemas)`.

    `finish` convierte la salida del modelo en el resultado y devuelve los problemas
    de calidad; si hay problemas y quedan intentos, se regenera. Si se agotan, se
    devuelve el último resultado parcial (puede ser `None`) con sus problemas, para
    que quien llama decida (por ejemplo, un lote conserva los ítems válidos).
    """
    schema = strict_json_schema(output_model.model_json_schema())
    feedback = initial_feedback
    result: R | None = None
    for _ in range(max_retries + 1):
        timeout = budget.next_timeout()
        if timeout is None:
            if accounting.attempts == 0:
                raise ServiceError("provider_timeout", "Not enough time left for the provider.")
            break
        accounting.attempts += 1
        completion = await client.complete_structured(
            prompt.messages(payload, feedback), output_model.__name__, schema, timeout
        )
        accounting.model = completion.model
        accounting.add(completion.input_tokens, completion.output_tokens)
        try:
            parsed = output_model.model_validate(parse_json(completion.content))
        except ValueError as error:  # JSONDecodeError y ValidationError
            feedback = _schema_feedback(error)
            result = None
            logger.info("%s: output rejected by schema (%d issues)", prompt.id, len(feedback))
            continue
        result, feedback = finish(parsed)
        if not feedback:
            return result, []
        logger.info("%s: output rejected by quality rules (%d issues)", prompt.id, len(feedback))
    return result, feedback or ["no valid output"]


def _schema_feedback(error: ValueError) -> list[str]:
    if isinstance(error, ValidationError):
        return [
            f"{'.'.join(str(p) for p in issue['loc']) or 'root'}: {issue['msg']}"
            for issue in error.errors(include_input=False, include_url=False)[:10]
        ]
    return ["the answer was not valid JSON"]


def estimate_cost(
    input_tokens: int | None,
    output_tokens: int | None,
    price_input: float | None,
    price_output: float | None,
) -> float | None:
    """USD con los precios configurados; `None` si falta un precio o un conteo."""
    if input_tokens is None or output_tokens is None:
        return None
    if price_input is None or price_output is None:
        return None
    return round((input_tokens * price_input + output_tokens * price_output) / 1_000_000, 8)

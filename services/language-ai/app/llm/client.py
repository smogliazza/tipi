"""Cliente para APIs compatibles con OpenAI (`POST {base_url}/chat/completions`).

Sirve para la API de OpenAI, DeepSeek, Ollama (≥ 0.5) y vLLM (ADR-0014). Pide salida
estructurada con `response_format: json_schema` estricto; aun así, quien llama valida
siempre la respuesta. Nunca registra el contenido de los mensajes ni la clave.
"""

import copy
import json
import logging
import re
from dataclasses import dataclass
from typing import Any, Literal, Protocol

import httpx2 as httpx

from app.errors import ServiceError

logger = logging.getLogger("tipi.language_ai.llm")

# Palabras clave de JSON Schema que algunos proveedores rechazan en modo estricto.
# La validación completa la hace Pydantic después.
_UNSUPPORTED_KEYWORDS = frozenset(
    {
        "default",
        "minLength",
        "maxLength",
        "minItems",
        "maxItems",
        "minimum",
        "maximum",
        "exclusiveMinimum",
        "exclusiveMaximum",
        "pattern",
        "format",
        "discriminator",
        "title",
        "description",
    }
)
_THINK_BLOCK = re.compile(r"^\s*<think>.*?</think>\s*", re.DOTALL)


@dataclass(frozen=True)
class Message:
    role: str
    content: str


@dataclass(frozen=True)
class RawCompletion:
    content: str
    model: str
    input_tokens: int | None
    output_tokens: int | None


class LLMClient(Protocol):
    name: str
    model: str

    async def complete_structured(
        self,
        messages: list[Message],
        schema_name: str,
        json_schema: dict[str, Any],
        timeout_s: float,
    ) -> RawCompletion: ...

    async def aclose(self) -> None: ...


def strict_json_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """Adapta un JSON Schema de Pydantic al modo estricto de *structured outputs*.

    Todas las propiedades pasan a ser obligatorias (los opcionales ya admiten `null`),
    se prohíben propiedades extra y se quitan las palabras clave no admitidas.
    """

    def walk(node: Any) -> Any:
        if isinstance(node, list):
            return [walk(item) for item in node]
        if not isinstance(node, dict):
            return node
        out: dict[str, Any] = {}
        for key, value in node.items():
            if key in _UNSUPPORTED_KEYWORDS:
                continue
            if key in ("properties", "$defs"):
                # Mapas nombre → esquema: los nombres (p. ej. `title`) no se filtran.
                out[key] = {name: walk(sub) for name, sub in value.items()}
            else:
                out[key] = walk(value)
        if "oneOf" in out:  # uniones discriminadas: el modo estricto solo admite anyOf
            out["anyOf"] = out.pop("oneOf")
        if "const" in out:
            out["enum"] = [out.pop("const")]
        if out.get("type") == "object" and "properties" in out:
            out["required"] = list(out["properties"].keys())
            out["additionalProperties"] = False
        return out

    result: dict[str, Any] = walk(copy.deepcopy(schema))
    return result


StructuredOutputMode = Literal["json_schema", "json_object", "prompt"]


def schema_instruction(json_schema: dict[str, Any]) -> str:
    """Instrucción con el esquema, para proveedores sin `json_schema` en `response_format`."""
    return (
        "Respond with a single JSON object (no prose, no code fences) that conforms to "
        "this JSON Schema:\n" + json.dumps(json_schema, ensure_ascii=False, separators=(",", ":"))
    )


class OpenAICompatibleClient:
    """Cualquier servidor con `POST /chat/completions` al estilo OpenAI.

    `structured_output` adapta cómo se pide JSON, porque no todos los proveedores
    soportan lo mismo (ADR-0015):

    - `json_schema`: `response_format` con el esquema estricto (OpenAI, Ollama ≥ 0.5, vLLM).
    - `json_object`: `response_format: {"type": "json_object"}` + el esquema en el mensaje de
      sistema (DeepSeek Chat Completions).
    - `prompt`: sin `response_format`, solo el esquema en el mensaje de sistema (servidores
      que no soportan ninguno de los dos).

    En todos los casos la salida se valida después con Pydantic y las reglas de calidad.
    `name` identifica al proveedor en `usage.provider`, en la caché y en las métricas.
    """

    def __init__(
        self,
        base_url: str,
        model: str,
        api_key: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
        structured_output: StructuredOutputMode = "json_schema",
        name: str = "openai_compatible",
        reasoning_effort: str | None = None,
    ) -> None:
        self.name = name
        self.reasoning_effort = reasoning_effort
        self.structured_output = structured_output
        self.model = model
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        self._http = httpx.AsyncClient(
            base_url=base_url.rstrip("/"), headers=headers, transport=transport
        )

    async def complete_structured(
        self,
        messages: list[Message],
        schema_name: str,
        json_schema: dict[str, Any],
        timeout_s: float,
    ) -> RawCompletion:
        wire = [{"role": m.role, "content": m.content} for m in messages]
        body: dict[str, Any] = {"model": self.model, "messages": wire}
        if self.reasoning_effort:
            body["reasoning_effort"] = self.reasoning_effort
        if self.structured_output == "json_schema":
            body["response_format"] = {
                "type": "json_schema",
                "json_schema": {"name": schema_name, "strict": True, "schema": json_schema},
            }
        else:
            # Un solo mensaje de sistema: algunas plantillas de modelos abiertos no admiten dos.
            if wire and wire[0]["role"] == "system":
                wire[0] = {
                    **wire[0],
                    "content": wire[0]["content"] + "\n\n" + schema_instruction(json_schema),
                }
            else:
                wire.insert(0, {"role": "system", "content": schema_instruction(json_schema)})
            if self.structured_output == "json_object":
                body["response_format"] = {"type": "json_object"}
        try:
            response = await self._http.post("/chat/completions", json=body, timeout=timeout_s)
        except httpx.TimeoutException:
            raise ServiceError("provider_timeout") from None
        except httpx.RequestError as error:
            logger.warning("LLM provider unreachable (%s)", type(error).__name__)
            raise ServiceError("provider_error", "The provider could not be reached.") from None

        if response.status_code == 429:
            raise ServiceError("provider_rate_limited")
        if response.status_code >= 400:
            # 4xx distintos de 429 (clave inválida, modelo inexistente) no se arreglan reintentando.
            logger.warning("LLM provider answered HTTP %s", response.status_code)
            raise ServiceError(
                "provider_error",
                f"The provider answered HTTP {response.status_code}.",
                retryable=response.status_code >= 500,
            )

        try:
            payload = response.json()
            choice = payload["choices"][0]
            content = choice["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError):
            raise ServiceError("provider_error", "Unexpected provider response.") from None
        if not isinstance(content, str):
            # Por ejemplo, una negativa del modelo (`refusal`) sin contenido.
            content = ""
        usage = payload.get("usage") or {}
        return RawCompletion(
            content=_THINK_BLOCK.sub("", content),
            model=str(payload.get("model") or self.model),
            input_tokens=_int_or_none(usage.get("prompt_tokens")),
            output_tokens=_int_or_none(usage.get("completion_tokens")),
        )

    async def aclose(self) -> None:
        await self._http.aclose()


def _int_or_none(value: object) -> int | None:
    return value if isinstance(value, int) and value >= 0 else None


def parse_json(content: str) -> Any:
    """JSON de la respuesta; tolera un bloque ```json``` alrededor."""
    text = content.strip()
    if text.startswith("```"):
        text = text.strip("`")
        text = text.removeprefix("json").strip()
    return json.loads(text)

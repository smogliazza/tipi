import asyncio
import json
import os
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.errors import ServiceError
from app.llm.client import Message, RawCompletion

TEST_TOKEN = "test-internal-token-0123456789abcdef"

# Configuración mínima válida, antes de importar la app (que valida al crearse).
os.environ.update(
    {
        "APP_ENV": "test",
        "INTERNAL_SERVICE_TOKEN": TEST_TOKEN,
        "TRANSLATION_PROVIDER": "demo",
        "CONTENT_PROVIDER": "demo",
    }
)


@pytest.fixture
def client() -> Iterator[TestClient]:
    from app.main import create_app

    with TestClient(create_app()) as test_client:
        yield test_client


# --- Proveedor LLM simulado (cero tokens) ------------------------------------

Scripted = str | dict[str, Any] | ServiceError | float


@dataclass
class FakeLLM:
    """Devuelve respuestas guionadas en orden.

    Cada elemento es un `dict` (se serializa como JSON válido), un `str` (contenido
    crudo, por ejemplo JSON roto), un `ServiceError` (se lanza) o un `float`
    (demora en segundos antes de lanzar `provider_timeout` si supera el timeout).
    """

    script: list[Scripted]
    name: str = "openai_compatible"
    model: str = "fake-model"
    calls: list[dict[str, Any]] = field(default_factory=list)

    async def complete_structured(
        self,
        messages: list[Message],
        schema_name: str,
        json_schema: dict[str, Any],
        timeout_s: float,
    ) -> RawCompletion:
        self.calls.append(
            {
                "messages": messages,
                "schema_name": schema_name,
                "schema": json_schema,
                "timeout_s": timeout_s,
            }
        )
        if not self.script:
            raise AssertionError("FakeLLM: no quedan respuestas guionadas")
        step = self.script.pop(0)
        if isinstance(step, ServiceError):
            raise step
        if isinstance(step, float):
            if step > timeout_s:
                await asyncio.sleep(timeout_s)
                raise ServiceError("provider_timeout")
            await asyncio.sleep(step)
            raise AssertionError("FakeLLM: una demora debe superar el timeout")
        content = step if isinstance(step, str) else json.dumps(step, ensure_ascii=False)
        return RawCompletion(content=content, model=self.model, input_tokens=100, output_tokens=50)

    async def aclose(self) -> None:
        return None


def llm_settings(**overrides: Any) -> Any:
    from app.config import Settings

    values: dict[str, Any] = {
        "app_env": "test",
        "internal_service_token": TEST_TOKEN,
        "translation_provider": "llm",
        "content_provider": "llm",
        "llm_base_url": "http://fake-llm.invalid/v1",
        "llm_model": "fake-model",
        "llm_price_input_per_mtok": 0.2,
        "llm_price_output_per_mtok": 1.25,
        "generation_max_retries": 1,
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


def llm_client(fake: FakeLLM, **overrides: Any) -> TestClient:
    from app.main import create_app

    return TestClient(create_app(settings=llm_settings(**overrides), llm_client=fake))


HEADERS = {"X-Internal-Token": TEST_TOKEN}

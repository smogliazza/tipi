"""`OpenAICompatibleClient` contra un transporte HTTP simulado (sin red, sin tokens)."""

import asyncio
import json
from collections.abc import Callable
from typing import Any

import httpx2 as httpx
import pytest

from app.errors import ServiceError
from app.llm.client import Message, OpenAICompatibleClient, parse_json, strict_json_schema
from app.schemas.exercises import GeneratedBatch
from app.schemas.scenarios import GeneratedScenarios

Handler = Callable[[httpx.Request], httpx.Response]


def run(handler: Handler, api_key: str | None = "sk-test") -> Any:
    async def go() -> Any:
        client = OpenAICompatibleClient(
            base_url="https://llm.example/v1/",
            model="model-x",
            api_key=api_key,
            transport=httpx.MockTransport(handler),
        )
        try:
            return await client.complete_structured(
                [Message("system", "s"), Message("user", "u")], "Out", {"type": "object"}, 3.0
            )
        finally:
            await client.aclose()

    return asyncio.run(go())


def ok(content: Any, usage: dict[str, int] | None = None) -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "model": "model-x-2026",
            "choices": [{"message": {"content": content}}],
            "usage": {"prompt_tokens": 12, "completion_tokens": 7} if usage is None else usage,
        },
    )


def test_request_shape_and_usage() -> None:
    seen: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        seen["body"] = json.loads(request.content)
        return ok('{"a": 1}')

    result = run(handler)
    assert seen["url"] == "https://llm.example/v1/chat/completions"
    assert seen["auth"] == "Bearer sk-test"
    body = seen["body"]
    assert body["model"] == "model-x"
    assert body["response_format"]["type"] == "json_schema"
    assert body["response_format"]["json_schema"]["strict"] is True
    assert [m["role"] for m in body["messages"]] == ["system", "user"]
    assert (result.content, result.model) == ('{"a": 1}', "model-x-2026")
    assert (result.input_tokens, result.output_tokens) == (12, 7)


def test_no_authorization_header_without_key() -> None:
    seen: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["auth"] = request.headers.get("authorization")
        return ok("{}")

    run(handler, api_key=None)
    assert seen["auth"] is None


def test_strips_reasoning_block_and_handles_missing_usage() -> None:
    result = run(lambda _: ok('<think>hmm</think>\n{"a": 1}', usage={}))
    assert result.content == '{"a": 1}'
    assert result.input_tokens is None


def test_refusal_without_content_returns_empty_string() -> None:
    assert run(lambda _: ok(None)).content == ""


@pytest.mark.parametrize(
    ("status", "code", "retryable"),
    [
        (429, "provider_rate_limited", True),
        (500, "provider_error", True),
        (503, "provider_error", True),
        (401, "provider_error", False),
        (404, "provider_error", False),
    ],
)
def test_http_errors_are_typed(status: int, code: str, retryable: bool) -> None:
    with pytest.raises(ServiceError) as caught:
        run(lambda _: httpx.Response(status, json={"error": {"message": "secret detail"}}))
    assert caught.value.code == code
    assert caught.value.retryable is retryable
    assert "secret detail" not in caught.value.message


def test_timeout_and_connection_errors() -> None:
    def timeout(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    def refused(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    with pytest.raises(ServiceError) as caught:
        run(timeout)
    assert caught.value.code == "provider_timeout"
    with pytest.raises(ServiceError) as caught:
        run(refused)
    assert (caught.value.code, caught.value.retryable) == ("provider_error", True)


def test_malformed_payload() -> None:
    with pytest.raises(ServiceError) as caught:
        run(lambda _: httpx.Response(200, json={"unexpected": True}))
    assert caught.value.code == "provider_error"


def test_parse_json_tolerates_code_fence() -> None:
    assert parse_json('```json\n{"a": 1}\n```') == {"a": 1}
    with pytest.raises(ValueError):
        parse_json("not json")


def test_strict_schema_keeps_property_names_and_requires_all() -> None:
    schema = strict_json_schema(GeneratedScenarios.model_json_schema())
    scenario = schema["$defs"]["GeneratedScenario"]
    assert "title" in scenario["properties"]  # nombre de campo, no la palabra clave
    assert set(scenario["required"]) == set(scenario["properties"])
    assert scenario["additionalProperties"] is False
    assert "maxLength" not in json.dumps(schema)


def test_strict_schema_turns_discriminated_union_into_any_of() -> None:
    text = json.dumps(strict_json_schema(GeneratedBatch.model_json_schema()))
    assert "oneOf" not in text and "anyOf" in text
    assert '"const"' not in text and "discriminator" not in text


def run_mode(
    mode: str, messages: list[Message] | None = None, reasoning_effort: str | None = None
) -> dict[str, Any]:
    seen: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return ok('{"a": 1}')

    async def go() -> None:
        client = OpenAICompatibleClient(
            base_url="https://llm.example/v1",
            model="m",
            transport=httpx.MockTransport(handler),
            structured_output=mode,  # type: ignore[arg-type]
            name="deepseek",
            reasoning_effort=reasoning_effort,
        )
        try:
            await client.complete_structured(
                messages or [Message("system", "s"), Message("user", "u")],
                "Out",
                {"type": "object", "properties": {"a": {"type": "integer"}}},
                3.0,
            )
        finally:
            await client.aclose()

    asyncio.run(go())
    return seen


def test_json_object_mode_for_deepseek() -> None:
    body = run_mode("json_object")
    assert body["response_format"] == {"type": "json_object"}
    # Un solo mensaje de sistema, con el esquema agregado (DeepSeek exige pedir JSON).
    roles = [m["role"] for m in body["messages"]]
    assert roles == ["system", "user"]
    system = body["messages"][0]["content"]
    assert system.startswith("s\n\n") and "JSON Schema" in system and '"a"' in system


def test_prompt_mode_sends_no_response_format() -> None:
    body = run_mode("prompt", [Message("user", "u")])
    assert "response_format" not in body
    assert body["messages"][0]["role"] == "system"
    assert "JSON Schema" in body["messages"][0]["content"]


def test_json_schema_mode_keeps_messages_untouched() -> None:
    body = run_mode("json_schema")
    assert body["response_format"]["type"] == "json_schema"
    assert body["messages"][0]["content"] == "s"


def test_reasoning_effort_is_sent_only_when_configured() -> None:
    assert "reasoning_effort" not in run_mode("json_schema")
    assert run_mode("json_schema", reasoning_effort="none")["reasoning_effort"] == "none"

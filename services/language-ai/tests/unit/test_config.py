from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from app.config import InvalidSettingsError, Settings, get_settings

VALID_TOKEN = "x" * 32


def build(**overrides: Any) -> Settings:
    values: dict[str, Any] = {"app_env": "test", "internal_service_token": VALID_TOKEN}
    values.update(overrides)
    return Settings(_env_file=None, **values)


def test_defaults_to_demo_mode() -> None:
    settings = build()
    assert settings.translation_provider == "demo"
    assert settings.content_provider == "demo"
    assert settings.mode == "demo"


def test_rejects_missing_app_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("APP_ENV", raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, internal_service_token=VALID_TOKEN)  # type: ignore[call-arg]


def test_rejects_short_internal_token() -> None:
    with pytest.raises(ValidationError):
        build(internal_service_token="short")


def test_rejects_unknown_provider() -> None:
    with pytest.raises(ValidationError):
        build(translation_provider="magic")


def test_llm_without_base_url_or_model_does_not_start() -> None:
    with pytest.raises(ValidationError, match="LLM_BASE_URL"):
        build(translation_provider="llm")
    with pytest.raises(ValidationError, match="LLM_MODEL"):
        build(content_provider="llm", llm_base_url="https://api.example.com/v1")


def test_live_mode_when_no_demo_provider() -> None:
    settings = build(
        translation_provider="llm",
        content_provider="llm",
        llm_base_url="https://api.example.com/v1",
        llm_model="some-model",
    )
    assert settings.mode == "live"


def test_dedicated_translation_is_not_offered() -> None:
    # Descartada en ADR-0014: no se acepta una opción sin implementar.
    with pytest.raises(ValidationError, match="translation_provider"):
        build(translation_provider="deepl")


def test_prompt_version_must_exist() -> None:
    with pytest.raises(ValidationError, match="translate/v9"):
        build(prompt_version_translate="v9")
    with pytest.raises(ValidationError):
        build(prompt_version_exercises="../../etc")


def test_generation_retries_are_bounded() -> None:
    with pytest.raises(ValidationError):
        build(generation_max_retries=3)


def test_empty_values_count_as_unset(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "APP_ENV=test\n"
        f"INTERNAL_SERVICE_TOKEN={VALID_TOKEN}\n"
        "LLM_BASE_URL=\nLLM_API_KEY=\nLLM_PRICE_INPUT_PER_MTOK=\nGENERATION_MAX_RETRIES=\n",
        encoding="utf-8",
    )
    settings = Settings(_env_file=env_file)  # type: ignore[call-arg]
    assert settings.llm_base_url is None
    assert settings.llm_price_input_per_mtok is None
    assert settings.generation_max_retries == 1


def test_invalid_settings_error_never_shows_values(monkeypatch: pytest.MonkeyPatch) -> None:
    secret = "short-secret"
    monkeypatch.setenv("INTERNAL_SERVICE_TOKEN", secret)
    monkeypatch.setenv("TRANSLATION_PROVIDER", "llm")
    get_settings.cache_clear()
    try:
        with pytest.raises(InvalidSettingsError) as raised:
            get_settings()
    finally:
        get_settings.cache_clear()
    message = str(raised.value)
    assert "INTERNAL_SERVICE_TOKEN" in message
    assert secret not in message


def test_provider_label_and_structured_output() -> None:
    settings = build(
        translation_provider="llm",
        llm_base_url="https://api.deepseek.com",
        llm_model="deepseek-flash",
        llm_structured_output="json_object",
        llm_provider_label="deepseek",
    )
    assert (settings.llm_structured_output, settings.llm_provider_label) == (
        "json_object",
        "deepseek",
    )
    with pytest.raises(ValidationError):
        build(llm_structured_output="xml")
    with pytest.raises(ValidationError):
        build(llm_provider_label="DeepSeek!")
    with pytest.raises(ValidationError, match="demo"):
        build(llm_provider_label="demo")

"""Construye los proveedores según la configuración (ADR-0014)."""

from dataclasses import dataclass

from app.config import Settings
from app.llm.client import LLMClient, OpenAICompatibleClient
from app.prompts import load_prompt
from app.providers.base import ContentProvider, TranslationProvider
from app.providers.demo import DemoContentProvider, DemoTranslationProvider, load_dictionary
from app.providers.llm import GenerationOptions, LLMContentProvider, LLMTranslationProvider


@dataclass
class Providers:
    translation: TranslationProvider
    content: ContentProvider
    llm_client: LLMClient | None

    async def aclose(self) -> None:
        if self.llm_client is not None:
            await self.llm_client.aclose()


def build_providers(settings: Settings, llm_client: LLMClient | None = None) -> Providers:
    """`llm_client` permite inyectar un cliente simulado en los tests."""
    load_dictionary()  # valida el diccionario demo al arrancar
    uses_llm = "llm" in (settings.translation_provider, settings.content_provider)
    if uses_llm and llm_client is None:
        # `check_providers` en Settings garantiza que estén definidas.
        llm_client = OpenAICompatibleClient(
            base_url=settings.llm_base_url or "",
            model=settings.llm_model or "",
            api_key=settings.llm_api_key.get_secret_value() if settings.llm_api_key else None,
            structured_output=settings.llm_structured_output,
            name=settings.llm_provider_label,
            reasoning_effort=settings.llm_reasoning_effort,
        )
    options = GenerationOptions(
        max_retries=settings.generation_max_retries,
        price_input=settings.llm_price_input_per_mtok,
        price_output=settings.llm_price_output_per_mtok,
    )
    translation: TranslationProvider
    content: ContentProvider
    if settings.translation_provider == "llm" and llm_client is not None:
        translation = LLMTranslationProvider(
            llm_client,
            load_prompt("translate", settings.prompt_version_translate),
            options,
        )
    else:
        translation = DemoTranslationProvider()
    if settings.content_provider == "llm" and llm_client is not None:
        content = LLMContentProvider(
            llm_client,
            load_prompt("scenarios", settings.prompt_version_scenarios),
            load_prompt("exercises", settings.prompt_version_exercises),
            options,
        )
    else:
        content = DemoContentProvider()
    return Providers(
        translation=translation, content=content, llm_client=llm_client if uses_llm else None
    )

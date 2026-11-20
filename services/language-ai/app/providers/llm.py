"""Proveedores `llm`: traducción y contenido sobre un `LLMClient` (ADR-0014)."""

import logging
from dataclasses import dataclass

from app.errors import ServiceError
from app.llm.client import LLMClient
from app.pipelines.generate import Accounting, Budget, estimate_cost, generate
from app.pipelines.quality import (
    clean_definition,
    clean_translation_definitions,
    exercise_issues,
    find_span,
    scenario_issues,
    translation_issues,
)
from app.prompts import Prompt
from app.providers.base import ProviderOutput
from app.schemas.common import Usage
from app.schemas.exercises import (
    Exercise,
    ExerciseBatchData,
    ExerciseItemRequest,
    ExerciseItemResult,
    ExercisesRequest,
    GeneratedBatch,
    ItemError,
)
from app.schemas.scenarios import (
    GeneratedScenarios,
    Scenario,
    ScenarioData,
    ScenarioRequest,
    TargetSpan,
)
from app.schemas.translation import TranslationContent, TranslationData, TranslationRequest

logger = logging.getLogger("tipi.language_ai.providers")


@dataclass(frozen=True)
class GenerationOptions:
    max_retries: int = 1
    price_input: float | None = None
    price_output: float | None = None


class _LLMBase:
    def __init__(self, client: LLMClient, options: GenerationOptions) -> None:
        self.client = client
        self.max_retries = options.max_retries
        self.price_input = options.price_input
        self.price_output = options.price_output

    @property
    def name(self) -> str:
        return self.client.name

    def usage(self, prompt: Prompt, acc: Accounting) -> Usage:
        return Usage(
            provider=self.client.name,
            model=acc.model or self.client.model,
            prompt_version=prompt.id,
            attempts=acc.attempts,
            latency_ms=acc.latency_ms,
            input_tokens=acc.input_tokens,
            output_tokens=acc.output_tokens,
            estimated_cost_usd=estimate_cost(
                acc.input_tokens, acc.output_tokens, self.price_input, self.price_output
            ),
        )


class LLMTranslationProvider(_LLMBase):
    def __init__(
        self,
        client: LLMClient,
        prompt: Prompt,
        options: GenerationOptions,
    ) -> None:
        super().__init__(client, options)
        self.prompt = prompt

    async def translate(
        self, req: TranslationRequest, budget: Budget
    ) -> ProviderOutput[TranslationData]:
        acc = Accounting()

        def finish(content: TranslationContent) -> tuple[TranslationData, list[str]]:
            data = TranslationData(
                source_text=req.text,
                source_language=req.source_language,
                target_language=req.target_language,
                **content.model_dump(),
            )
            # Una definición que no sirve se descarta; no es motivo para regenerar.
            return clean_translation_definitions(req, data), translation_issues(req, data)

        data, issues = await generate(
            client=self.client,
            prompt=self.prompt,
            payload=req.model_dump(exclude={"request_id"}),
            output_model=TranslationContent,
            finish=finish,
            max_retries=self.max_retries,
            budget=budget,
            accounting=acc,
        )
        if issues or data is None:
            raise ServiceError("generation_failed_validation")
        return ProviderOutput(data=data, mode="live", usage=self.usage(self.prompt, acc))


class LLMContentProvider(_LLMBase):
    def __init__(
        self,
        client: LLMClient,
        scenarios_prompt: Prompt,
        exercises_prompt: Prompt,
        options: GenerationOptions,
    ) -> None:
        super().__init__(client, options)
        self.scenarios_prompt = scenarios_prompt
        self.exercises_prompt = exercises_prompt

    async def generate_scenarios(
        self, req: ScenarioRequest, budget: Budget
    ) -> ProviderOutput[ScenarioData]:
        acc = Accounting()

        def finish(generated: GeneratedScenarios) -> tuple[ScenarioData | None, list[str]]:
            scenarios: list[Scenario] = []
            issues: list[str] = []
            for index, item in enumerate(generated.scenarios):
                span = _locate(item.text, item.target_form, req.term)
                if span is None:
                    issues.append(f"scenario {index + 1}: target_form not found in text")
                    continue
                scenarios.append(
                    Scenario(
                        **item.model_dump(exclude={"target_form"}),
                        target_span=TargetSpan(start=span[0], end=span[1]),
                    )
                )
            issues += scenario_issues(req, scenarios)
            return (ScenarioData(scenarios=scenarios) if scenarios else None), issues

        data, issues = await generate(
            client=self.client,
            prompt=self.scenarios_prompt,
            payload=req.model_dump(exclude={"request_id"}),
            output_model=GeneratedScenarios,
            finish=finish,
            max_retries=self.max_retries,
            budget=budget,
            accounting=acc,
        )
        if issues or data is None:
            raise ServiceError("generation_failed_validation")
        return ProviderOutput(data=data, mode="live", usage=self.usage(self.scenarios_prompt, acc))

    async def generate_exercises(
        self, req: ExercisesRequest, budget: Budget
    ) -> ProviderOutput[ExerciseBatchData]:
        """Lote con regeneración por ítem: solo se vuelven a pedir los ítems inválidos."""
        acc = Accounting()
        valid: dict[str, list[Exercise]] = {}
        definitions: dict[str, str | None] = {}
        failed: dict[str, ItemError] = {}
        pending = list(req.items)
        feedback: list[str] | None = None

        for round_number in range(self.max_retries + 1):
            by_ref = {item.ref: item for item in pending}

            def finish(
                batch: GeneratedBatch, by_ref: dict[str, ExerciseItemRequest] = by_ref
            ) -> tuple[dict[str, list[Exercise]], list[str]]:
                accepted: dict[str, list[Exercise]] = {}
                issues: list[str] = []
                for generated in batch.items:
                    item = by_ref.get(generated.ref)
                    if item is None or generated.ref in accepted:
                        continue
                    item_issues = exercise_issues(item, list(generated.exercises))
                    if item_issues:
                        issues += [f"item {generated.ref}: {issue}" for issue in item_issues]
                    else:
                        accepted[generated.ref] = list(generated.exercises)
                        if item.want_definition:
                            definitions[generated.ref] = clean_definition(
                                generated.definition, item.term
                            )
                returned = {generated.ref for generated in batch.items}
                issues += [
                    f"item {ref}: missing in the answer" for ref in by_ref if ref not in returned
                ]
                return accepted, issues

            payload = req.model_dump(exclude={"request_id", "items"})
            payload["items"] = [item.model_dump() for item in pending]
            try:
                accepted, feedback = await generate(
                    client=self.client,
                    prompt=self.exercises_prompt,
                    payload=payload,
                    output_model=GeneratedBatch,
                    finish=finish,
                    max_retries=0,
                    budget=budget,
                    accounting=acc,
                    initial_feedback=feedback,
                )
            except ServiceError as error:
                if round_number == 0:
                    raise
                # Ya hay ítems válidos: se devuelven y el resto queda con el error.
                for item in pending:
                    failed[item.ref] = ItemError(code=error.code, message=error.message)
                pending = []
                break
            valid.update(accepted or {})
            pending = [item for item in pending if item.ref not in valid]
            if not pending:
                break

        for item in pending:
            failed[item.ref] = ItemError(
                code="generation_failed_validation",
                message="The provider output did not pass validation.",
            )
        items = [
            ExerciseItemResult(
                ref=item.ref,
                exercises=valid.get(item.ref, []),
                definition=definitions.get(item.ref),
                errors=[failed[item.ref]] if item.ref in failed else [],
            )
            for item in req.items
        ]
        return ProviderOutput(
            data=ExerciseBatchData(items=items),
            mode="live",
            usage=self.usage(self.exercises_prompt, acc),
        )


def _locate(text: str, target_form: str, term: str) -> tuple[int, int] | None:
    start = text.find(target_form)
    if start < 0:
        start = text.casefold().find(target_form.casefold())
    if start >= 0 and len(text.casefold()) == len(text):
        return start, start + len(target_form)
    return find_span(text, term)

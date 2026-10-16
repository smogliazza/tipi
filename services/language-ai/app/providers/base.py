"""Interfaces de los adaptadores (docs/architecture/ai-providers.md)."""

from dataclasses import dataclass
from typing import Protocol

from app.pipelines.generate import Budget
from app.schemas.common import Mode, Usage
from app.schemas.exercises import ExerciseBatchData, ExercisesRequest
from app.schemas.scenarios import ScenarioData, ScenarioRequest
from app.schemas.translation import TranslationData, TranslationRequest


@dataclass(frozen=True)
class ProviderOutput[T]:
    data: T
    mode: Mode
    usage: Usage


class TranslationProvider(Protocol):
    @property
    def name(self) -> str: ...

    async def translate(
        self, req: TranslationRequest, budget: Budget
    ) -> ProviderOutput[TranslationData]: ...


class ContentProvider(Protocol):
    @property
    def name(self) -> str: ...

    async def generate_scenarios(
        self, req: ScenarioRequest, budget: Budget
    ) -> ProviderOutput[ScenarioData]: ...

    async def generate_exercises(
        self, req: ExercisesRequest, budget: Budget
    ) -> ProviderOutput[ExerciseBatchData]: ...

"""Router `/internal/v1`: todo lo que cuelga de acá exige `X-Internal-Token`.

Operaciones sin efectos (no guardan nada): reintentarlas es seguro. NestJS puede
enviar `X-Deadline-Ms` con el tiempo que le queda; el servicio no empieza una
llamada al proveedor que no pueda terminar dentro de ese plazo.
"""

import logging
import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel

from app.api.security import require_internal_token
from app.config import Settings, get_settings
from app.errors import ServiceError
from app.pipelines.generate import Budget
from app.providers.registry import Providers
from app.schemas.exercises import EXERCISE_SCHEMA_VERSION, ExercisesRequest, ExercisesResponse
from app.schemas.scenarios import SCENARIO_SCHEMA_VERSION, ScenarioRequest, ScenarioResponse
from app.schemas.translation import (
    TRANSLATION_SCHEMA_VERSION,
    TranslationRequest,
    TranslationResponse,
)

logger = logging.getLogger("tipi.language_ai.internal")

router = APIRouter(prefix="/internal/v1", dependencies=[Depends(require_internal_token)])


class PingResponse(BaseModel):
    status: Literal["ok"]


@router.get("/ping")
def ping() -> PingResponse:
    return PingResponse(status="ok")


def get_providers(request: Request) -> Providers:
    providers: Providers = request.app.state.providers
    return providers


def get_budget(
    settings: Annotated[Settings, Depends(get_settings)],
    x_deadline_ms: Annotated[int | None, Header(ge=100, le=120_000)] = None,
) -> Budget:
    deadline = time.monotonic() + x_deadline_ms / 1000 if x_deadline_ms else None
    return Budget(per_call_s=settings.llm_timeout_s, deadline=deadline)


ProvidersDep = Annotated[Providers, Depends(get_providers)]
BudgetDep = Annotated[Budget, Depends(get_budget)]


def _log(operation: str, request_id: str, mode: str, attempts: int, latency_ms: int) -> None:
    # Nunca se registra el texto de la petición ni la salida del proveedor.
    logger.info(
        "%s request_id=%s mode=%s attempts=%d latency_ms=%d",
        operation,
        request_id,
        mode,
        attempts,
        latency_ms,
    )


@router.post("/translations")
async def translations(
    body: TranslationRequest, providers: ProvidersDep, budget: BudgetDep
) -> TranslationResponse:
    try:
        out = await providers.translation.translate(body, budget)
    except ServiceError as error:
        logger.info("translate request_id=%s error=%s", body.request_id, error.code)
        raise
    _log("translate", body.request_id, out.mode, out.usage.attempts, out.usage.latency_ms)
    return TranslationResponse(
        schema_version=TRANSLATION_SCHEMA_VERSION, mode=out.mode, data=out.data, usage=out.usage
    )


@router.post("/scenarios")
async def scenarios(
    body: ScenarioRequest, providers: ProvidersDep, budget: BudgetDep
) -> ScenarioResponse:
    try:
        out = await providers.content.generate_scenarios(body, budget)
    except ServiceError as error:
        logger.info("scenarios request_id=%s error=%s", body.request_id, error.code)
        raise
    _log("scenarios", body.request_id, out.mode, out.usage.attempts, out.usage.latency_ms)
    return ScenarioResponse(
        schema_version=SCENARIO_SCHEMA_VERSION, mode=out.mode, data=out.data, usage=out.usage
    )


@router.post("/exercises")
async def exercises(
    body: ExercisesRequest, providers: ProvidersDep, budget: BudgetDep
) -> ExercisesResponse:
    try:
        out = await providers.content.generate_exercises(body, budget)
    except ServiceError as error:
        logger.info("exercises request_id=%s error=%s", body.request_id, error.code)
        raise
    _log("exercises", body.request_id, out.mode, out.usage.attempts, out.usage.latency_ms)
    return ExercisesResponse(
        schema_version=EXERCISE_SCHEMA_VERSION, mode=out.mode, data=out.data, usage=out.usage
    )

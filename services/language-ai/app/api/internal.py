"""Router `/internal/v1`: todo lo que cuelga de acá exige `X-Internal-Token`.

En la Fase 1 solo existe `GET /internal/v1/ping`, que el backend usa en
`/api/v1/health/ready` para verificar que comparte el token correcto.
Las operaciones lingüísticas se agregan en la Fase 4.
"""

from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.security import require_internal_token

router = APIRouter(prefix="/internal/v1", dependencies=[Depends(require_internal_token)])


class PingResponse(BaseModel):
    status: Literal["ok"]


@router.get("/ping")
def ping() -> PingResponse:
    return PingResponse(status="ok")

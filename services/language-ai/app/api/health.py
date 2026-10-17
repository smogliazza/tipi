"""`GET /health`: proceso vivo y modo de proveedores. Sin autenticación ni datos sensibles."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from app import __version__
from app.config import Settings, get_settings

router = APIRouter()


class HealthResponse(BaseModel):
    status: Literal["ok"]
    mode: Literal["demo", "live"]
    translation_provider: str
    content_provider: str
    translation_adapter: str
    version: str


@router.get("/health")
def health(
    request: Request, settings: Annotated[Settings, Depends(get_settings)]
) -> HealthResponse:
    # `translation_adapter` es el `usage.provider` de las traducciones: NestJS lo usa
    # como parte de la clave de su caché, sin esperar a una llamada.
    return HealthResponse(
        status="ok",
        mode=settings.mode,
        translation_provider=settings.translation_provider,
        content_provider=settings.content_provider,
        translation_adapter=request.app.state.providers.translation.name,
        version=__version__,
    )

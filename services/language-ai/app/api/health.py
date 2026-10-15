"""`GET /health`: proceso vivo y modo de proveedores. Sin autenticación ni datos sensibles."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app import __version__
from app.config import Settings, get_settings

router = APIRouter()


class HealthResponse(BaseModel):
    status: Literal["ok"]
    mode: Literal["demo", "live"]
    translation_provider: str
    content_provider: str
    version: str


@router.get("/health")
def health(settings: Annotated[Settings, Depends(get_settings)]) -> HealthResponse:
    return HealthResponse(
        status="ok",
        mode=settings.mode,
        translation_provider=settings.translation_provider,
        content_provider=settings.content_provider,
        version=__version__,
    )

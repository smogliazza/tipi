"""Autenticación de las llamadas internas de NestJS (`X-Internal-Token`)."""

import hmac
from typing import Annotated

from fastapi import Depends, Header

from app.config import Settings, get_settings
from app.errors import ServiceError


def require_internal_token(
    settings: Annotated[Settings, Depends(get_settings)],
    x_internal_token: Annotated[str | None, Header()] = None,
) -> None:
    """Compara el token en tiempo constante. Sin token válido → 401."""
    expected = settings.internal_service_token.get_secret_value().encode()
    received = (x_internal_token or "").encode()
    if not hmac.compare_digest(received, expected):
        raise ServiceError("unauthorized", "Invalid internal token.")

"""Autenticación de las llamadas internas de NestJS (`X-Internal-Token`)."""

import hmac
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status

from app.config import Settings, get_settings


def require_internal_token(
    settings: Annotated[Settings, Depends(get_settings)],
    x_internal_token: Annotated[str | None, Header()] = None,
) -> None:
    """Compara el token en tiempo constante. Sin token válido → 401."""
    expected = settings.internal_service_token.get_secret_value().encode()
    received = (x_internal_token or "").encode()
    if not hmac.compare_digest(received, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "unauthorized",
                "message": "Invalid internal token.",
                "retryable": False,
            },
        )

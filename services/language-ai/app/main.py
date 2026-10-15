"""Punto de entrada del servicio lingüístico."""

import logging
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app import __version__
from app.api import health, internal
from app.config import InvalidSettingsError, get_settings

logger = logging.getLogger("tipi.language_ai")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()  # valida la configuración al arrancar
    logging.basicConfig(level=settings.log_level.upper().replace("WARN", "WARNING"))
    logger.info("language-ai iniciado (env=%s, mode=%s)", settings.app_env, settings.mode)
    yield


def create_app() -> FastAPI:
    # Validar antes de crear la app: si la configuración es inválida, no arranca.
    get_settings()
    app = FastAPI(
        title="TIPI language-ai",
        version=__version__,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )

    @app.exception_handler(HTTPException)
    async def typed_http_error(_: Request, exc: HTTPException) -> JSONResponse:
        detail: Any = exc.detail
        if isinstance(detail, dict) and "code" in detail:
            body = {"error": detail}
        else:
            body = {
                "error": {"code": "invalid_request", "message": str(detail), "retryable": False}
            }
        return JSONResponse(status_code=exc.status_code, content=body)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        body = {
            "error": {
                "code": "invalid_request",
                "message": "The request does not match the internal contract.",
                "retryable": False,
            }
        }
        return JSONResponse(status_code=400, content=body)

    app.include_router(health.router)
    app.include_router(internal.router)
    return app


try:
    app = create_app()
except InvalidSettingsError as error:
    # Mensaje claro y sin valores; el proceso no arranca.
    print(error, file=sys.stderr)
    raise SystemExit(1) from None

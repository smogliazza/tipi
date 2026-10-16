"""Punto de entrada del servicio lingüístico."""

import logging
import sys
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException

from app import __version__
from app.api import health, internal
from app.config import InvalidSettingsError, Settings, get_settings
from app.errors import ErrorCode, ServiceError
from app.llm.client import LLMClient
from app.providers.registry import build_providers

logger = logging.getLogger("tipi.language_ai")


MAX_BODY_BYTES = 16 * 1024


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    logging.basicConfig(level=settings.log_level.upper().replace("WARN", "WARNING"))
    logger.info(
        "language-ai iniciado (env=%s, mode=%s, translation=%s, content=%s)",
        settings.app_env,
        settings.mode,
        settings.translation_provider,
        settings.content_provider,
    )
    yield
    await app.state.providers.aclose()


def create_app(settings: Settings | None = None, llm_client: LLMClient | None = None) -> FastAPI:
    """`settings` y `llm_client` permiten a los tests usar un proveedor simulado."""
    # Validar antes de crear la app: si la configuración es inválida, no arranca.
    settings = settings or get_settings()
    app = FastAPI(
        title="TIPI language-ai",
        version=__version__,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.providers = build_providers(settings, llm_client)
    app.dependency_overrides[get_settings] = lambda: settings

    @app.middleware("http")
    async def limit_body(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        length = request.headers.get("content-length")
        if length is not None and (not length.isdigit() or int(length) > MAX_BODY_BYTES):
            error = ServiceError("invalid_request", "Body too large.")
            return JSONResponse(status_code=413, content=error.body())
        return await call_next(request)

    @app.exception_handler(ServiceError)
    async def service_error(_: Request, exc: ServiceError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content=exc.body())

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
        # Rutas inexistentes y métodos no permitidos, con el mismo sobre de error.
        code: ErrorCode = "not_found" if exc.status_code == 404 else "invalid_request"
        error = ServiceError(code, str(exc.detail))
        return JSONResponse(status_code=exc.status_code, content=error.body())

    @app.exception_handler(RequestValidationError)
    async def invalid_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        error = ServiceError("invalid_request", "The request does not match the internal contract.")
        return JSONResponse(status_code=400, content=error.body())

    app.include_router(health.router)
    app.include_router(internal.router)
    return app


try:
    app = create_app()
except InvalidSettingsError as error:
    # Mensaje claro y sin valores; el proceso no arranca.
    print(error, file=sys.stderr)
    raise SystemExit(1) from None

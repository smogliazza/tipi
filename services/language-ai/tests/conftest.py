import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

TEST_TOKEN = "test-internal-token-0123456789abcdef"

# Configuración mínima válida, antes de importar la app (que valida al crearse).
os.environ.update(
    {
        "APP_ENV": "test",
        "INTERNAL_SERVICE_TOKEN": TEST_TOKEN,
        "TRANSLATION_PROVIDER": "demo",
        "CONTENT_PROVIDER": "demo",
    }
)


@pytest.fixture
def client() -> Iterator[TestClient]:
    from app.main import create_app

    with TestClient(create_app()) as test_client:
        yield test_client

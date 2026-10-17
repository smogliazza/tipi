from fastapi.testclient import TestClient

from tests.conftest import TEST_TOKEN


def test_health_reports_demo_mode(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "mode": "demo",
        "translation_provider": "demo",
        "content_provider": "demo",
        "translation_adapter": "demo",
        "version": "0.1.0",
    }


def test_internal_ping_requires_token(client: TestClient) -> None:
    response = client.get("/internal/v1/ping")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"
    assert response.json()["error"]["retryable"] is False


def test_internal_ping_rejects_wrong_token(client: TestClient) -> None:
    response = client.get("/internal/v1/ping", headers={"X-Internal-Token": "wrong-token"})
    assert response.status_code == 401


def test_internal_ping_accepts_valid_token(client: TestClient) -> None:
    response = client.get("/internal/v1/ping", headers={"X-Internal-Token": TEST_TOKEN})
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_unknown_route_uses_typed_error(client: TestClient) -> None:
    response = client.get("/internal/v1/nope", headers={"X-Internal-Token": TEST_TOKEN})
    assert response.status_code == 404
    assert "code" in response.json()["error"]


def test_no_public_docs(client: TestClient) -> None:
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404


def test_health_reports_llm_adapter() -> None:
    from tests.conftest import FakeLLM, llm_client

    with llm_client(FakeLLM([])) as client:
        body = client.get("/health").json()
    assert (body["mode"], body["translation_adapter"]) == ("live", "openai_compatible")

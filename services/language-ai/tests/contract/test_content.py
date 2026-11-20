"""`POST /internal/v1/scenarios` y `/exercises` con demo y con LLM simulado."""

from typing import Any

from fastapi.testclient import TestClient

from app.errors import ServiceError
from tests.conftest import HEADERS, FakeLLM, llm_client

SCENARIO_REQUEST = {
    "request_id": "req_s",
    "term": "bark",
    "meaning": "ladrar",
    "learning_language": "en",
    "native_language": "es",
    "known_senses": ["ladrar", "corteza (de un árbol)"],
    "target_sense": "ladrar",
    "learner_level": "B1",
    "situation_types": ["daily_life"],
    "count": 1,
    "max_text_chars": 400,
}

GENERATED_SCENARIO = {
    "situation_type": "daily_life",
    "level": "B1",
    "title": "El perro del vecino",
    "text": "Every morning the neighbour's dog starts barking at the mail carrier.",
    "translation": "Cada mañana el perro del vecino empieza a ladrarle al cartero.",
    "target_form": "barking",
    "communicative_goal": "Describir una costumbre molesta",
}

CLOZE = {
    "type": "cloze",
    "prompt": {
        "instruction": "Completá con la palabra que falta.",
        "context": "The dogs ____ all night.",
        "hint": "ladrar",
    },
    "solution": {"accepted_answers": ["bark"], "case_sensitive": False},
    "explanation": "«Bark» es el sonido del perro.",
    "difficulty": 2,
}
CHOICE = {
    "type": "multiple_choice",
    "prompt": {
        "instruction": "¿Qué significa «bark» en esta frase?",
        "context": "The dogs bark at strangers.",
        "options": [
            {"id": "a", "text": "ladrar"},
            {"id": "b", "text": "correr"},
            {"id": "c", "text": "dormir"},
        ],
    },
    "solution": {"correct_option_id": "a"},
    "explanation": "Es lo que hacen los perros.",
    "difficulty": 1,
}


def exercise_request(*refs: str, types: list[str] | None = None) -> dict[str, Any]:
    return {
        "request_id": "req_e",
        "learning_language": "en",
        "native_language": "es",
        "learner_level": "B1",
        "items": [
            {
                "ref": ref,
                "term": "bark",
                "meaning": "ladrar",
                "known_senses": ["corteza (de un árbol)"],
                "examples": ["Dogs bark when strangers come near."],
                "scenario": None,
                "exercise_types": types or ["cloze"],
            }
            for ref in refs
        ],
    }


# --- Escenarios ----------------------------------------------------------------


def test_demo_scenarios_come_from_reviewed_examples(client: TestClient) -> None:
    response = client.post("/internal/v1/scenarios", headers=HEADERS, json=SCENARIO_REQUEST)
    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "demo"
    scenario = body["data"]["scenarios"][0]
    span = scenario["target_span"]
    assert scenario["text"][span["start"] : span["end"]].lower().startswith("bark")


def test_demo_scenarios_unknown_term(client: TestClient) -> None:
    response = client.post(
        "/internal/v1/scenarios", headers=HEADERS, json={**SCENARIO_REQUEST, "term": "quokka"}
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "demo_term_not_available"


def test_llm_scenario_span_is_computed_by_the_service() -> None:
    fake = FakeLLM([{"scenarios": [GENERATED_SCENARIO]}])
    with llm_client(fake) as client:
        body = client.post("/internal/v1/scenarios", headers=HEADERS, json=SCENARIO_REQUEST).json()
    scenario = body["data"]["scenarios"][0]
    assert "target_form" not in scenario
    span = scenario["target_span"]
    assert scenario["text"][span["start"] : span["end"]] == "barking"
    assert body["usage"]["prompt_version"] == "scenarios/v1"


def test_llm_scenario_wrong_count_or_type_is_regenerated() -> None:
    wrong = {"scenarios": [{**GENERATED_SCENARIO, "situation_type": "work"}]}
    fake = FakeLLM([wrong, {"scenarios": [GENERATED_SCENARIO]}])
    with llm_client(fake) as client:
        body = client.post("/internal/v1/scenarios", headers=HEADERS, json=SCENARIO_REQUEST).json()
    assert body["usage"]["attempts"] == 2


def test_llm_scenario_without_the_term_fails() -> None:
    missing = {
        **GENERATED_SCENARIO,
        "text": "Every morning the neighbour's cat sleeps on the sofa.",
        "target_form": "dog",
    }
    fake = FakeLLM([{"scenarios": [missing]}, {"scenarios": [missing]}])
    with llm_client(fake) as client:
        response = client.post("/internal/v1/scenarios", headers=HEADERS, json=SCENARIO_REQUEST)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "generation_failed_validation"


# --- Ejercicios ----------------------------------------------------------------


def test_demo_exercises_partial_batch(client: TestClient) -> None:
    request = exercise_request("a", types=["multiple_choice", "recall"])
    request["items"].append({**request["items"][0], "ref": "b", "term": "quokka"})
    body = client.post("/internal/v1/exercises", headers=HEADERS, json=request).json()
    first, second = body["data"]["items"]
    assert [e["type"] for e in first["exercises"]] == ["multiple_choice", "recall"]
    assert first["errors"] == []
    assert second["exercises"] == []
    assert second["errors"][0]["code"] == "demo_term_not_available"


def test_exercise_batch_limits(client: TestClient) -> None:
    too_many = exercise_request(*[str(i) for i in range(11)])
    assert client.post("/internal/v1/exercises", headers=HEADERS, json=too_many).status_code == 400
    duplicated = exercise_request("a", "a")
    assert (
        client.post("/internal/v1/exercises", headers=HEADERS, json=duplicated).status_code == 400
    )


def test_llm_exercises_return_a_definition_only_when_asked() -> None:
    clue = "to make the short, loud sound that a dog makes"
    batch = {
        "items": [
            {"ref": "a", "exercises": [CLOZE], "definition": clue},
            {"ref": "b", "exercises": [CLOZE], "definition": clue},
            {"ref": "c", "exercises": [CLOZE], "definition": "what a dog does when it barks"},
        ]
    }
    request = exercise_request("a", "b", "c")
    request["items"][0]["want_definition"] = True
    request["items"][2]["want_definition"] = True
    fake = FakeLLM([batch])
    with llm_client(fake) as client:
        body = client.post("/internal/v1/exercises", headers=HEADERS, json=request).json()
    assert [item["definition"] for item in body["data"]["items"]] == [clue, None, None]
    # La definición que se delata no regenera el ítem: los ejercicios valen.
    assert body["usage"]["attempts"] == 1
    assert all(item["exercises"] for item in body["data"]["items"])


def test_demo_exercises_definition_follows_the_saved_sense(client: TestClient) -> None:
    request = exercise_request("a", "b")
    request["items"][0]["want_definition"] = True
    request["items"][1] |= {"meaning": "corteza (de un árbol)", "want_definition": True}
    body = client.post("/internal/v1/exercises", headers=HEADERS, json=request).json()
    definitions = [item["definition"] for item in body["data"]["items"]]
    assert definitions == [
        "to make the short, loud sound that a dog makes",
        "the hard outer covering of a tree",
    ]


def test_llm_exercises_retry_only_invalid_items() -> None:
    bad_cloze = {**CLOZE, "prompt": {**CLOZE["prompt"], "context": "The dogs bark all night."}}
    first = {"items": [{"ref": "a", "exercises": [CLOZE]}, {"ref": "b", "exercises": [bad_cloze]}]}
    second = {"items": [{"ref": "b", "exercises": [CLOZE]}]}
    fake = FakeLLM([first, second])
    with llm_client(fake) as client:
        body = client.post(
            "/internal/v1/exercises", headers=HEADERS, json=exercise_request("a", "b")
        ).json()
    assert [item["errors"] for item in body["data"]["items"]] == [[], []]
    assert body["usage"]["attempts"] == 2
    # La segunda llamada solo pide el ítem inválido, con la retroalimentación.
    retry = fake.calls[1]["messages"][1].content
    assert '"ref": "b"' in retry and '"ref": "a"' not in retry
    assert "exactly one gap" in retry


def test_llm_exercises_keep_valid_items_when_retries_run_out() -> None:
    ambiguous = {
        **CHOICE,
        "prompt": {**CHOICE["prompt"], "options": [{"id": "a", "text": "ladrar"}] * 3},
    }
    batch = {
        "items": [
            {"ref": "a", "exercises": [CHOICE]},
            {"ref": "b", "exercises": [ambiguous]},
        ]
    }
    fake = FakeLLM([batch, {"items": [{"ref": "b", "exercises": [ambiguous]}]}])
    request = exercise_request("a", "b", types=["multiple_choice"])
    with llm_client(fake) as client:
        body = client.post("/internal/v1/exercises", headers=HEADERS, json=request).json()
    a, b = body["data"]["items"]
    assert a["exercises"][0]["type"] == "multiple_choice" and a["errors"] == []
    assert b["exercises"] == []
    assert b["errors"][0]["code"] == "generation_failed_validation"


def test_llm_exercises_provider_error_on_retry_keeps_valid_items() -> None:
    bad = {**CLOZE, "solution": {"accepted_answers": ["dog"], "case_sensitive": False}}
    first = {"items": [{"ref": "a", "exercises": [CLOZE]}, {"ref": "b", "exercises": [bad]}]}
    fake = FakeLLM([first, ServiceError("provider_timeout")])
    with llm_client(fake) as client:
        body = client.post(
            "/internal/v1/exercises", headers=HEADERS, json=exercise_request("a", "b")
        ).json()
    a, b = body["data"]["items"]
    assert a["errors"] == []
    assert b["errors"][0]["code"] == "provider_timeout"


def test_llm_exercises_provider_error_on_first_call_is_returned() -> None:
    fake = FakeLLM([ServiceError("provider_error")])
    with llm_client(fake) as client:
        response = client.post(
            "/internal/v1/exercises", headers=HEADERS, json=exercise_request("a")
        )
    assert response.status_code == 502
    assert response.json()["error"]["retryable"] is True

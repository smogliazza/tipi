"""Casos de evaluación contra el proveedor demo y con un LLM simulado (cero tokens)."""

import asyncio

from app.config import Settings
from app.evaluation import load_cases, render_report, run_all
from app.providers.registry import build_providers
from tests.conftest import TEST_TOKEN, FakeLLM, llm_settings


def test_cases_are_well_formed() -> None:
    for task in ("translate", "exercises"):
        cases = load_cases(task)
        ids = [case["id"] for case in cases]
        assert len(ids) == len(set(ids))
        assert any(case.get("in_demo") for case in cases)


def test_demo_passes_its_cases() -> None:
    settings = Settings(_env_file=None, app_env="test", internal_service_token=TEST_TOKEN)
    results = asyncio.run(run_all(build_providers(settings), only_demo=True))
    assert results
    failures = [(r.case_id, r.issues) for r in results if not r.ok]
    assert failures == []


def test_expectations_catch_known_mistakes() -> None:
    # Un modelo que confunde «actually» con «actualmente» debe fallar el caso.
    wrong = {
        "primary_translation": "actualmente",
        "part_of_speech": "adverb",
        "register": "neutral",
        "senses": [],
        "examples": [
            {"sentence": "Actually, I agree.", "translation": "Actualmente, estoy de acuerdo."}
        ],
    }
    fake = FakeLLM([wrong] * 40)
    providers = build_providers(llm_settings(generation_max_retries=0), fake)
    results = asyncio.run(run_all(providers, only_demo=True))
    actually = next(r for r in results if r.case_id == "false-friend-actually")
    assert not actually.ok
    assert any("error conocido" in issue for issue in actually.issues)
    report = render_report(results, "fake-model", "translate/v1")
    assert "| false-friend-actually | translate | falla |" in report

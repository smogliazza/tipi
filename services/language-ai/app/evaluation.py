"""Evaluación reproducible de proveedores (docs/architecture/ai-providers.md).

    make eval-language     # = uv run python -m app.evaluation

Corre los casos de `tests/eval_cases/` contra los proveedores configurados y escribe
un informe en `docs/architecture/ai-evaluations/`. **Con un proveedor real cuesta
tokens**: se ejecuta a mano, nunca en CI. Con el proveedor demo se niega a correr
(eso ya lo cubren los tests, `tests/eval/`).
"""

import asyncio
import json
import re
import sys
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.config import InvalidSettingsError, get_settings
from app.errors import ServiceError
from app.pipelines.generate import Budget
from app.pipelines.quality import fold
from app.providers.registry import Providers, build_providers
from app.schemas.exercises import ExercisesRequest
from app.schemas.translation import TranslationData, TranslationRequest

ROOT = Path(__file__).resolve().parents[1]
CASES_DIR = ROOT / "tests" / "eval_cases"
REPORTS_DIR = ROOT.parents[1] / "docs" / "architecture" / "ai-evaluations"


@dataclass
class CaseResult:
    case_id: str
    task: str
    ok: bool
    issues: list[str] = field(default_factory=list)
    attempts: int = 0
    latency_ms: int = 0
    cost_usd: float | None = None
    output: Any = None


def load_cases(task: str) -> list[dict[str, Any]]:
    data = json.loads((CASES_DIR / f"{task}.json").read_text(encoding="utf-8"))
    cases: list[dict[str, Any]] = data["cases"]
    return cases


def check_translation(expect: dict[str, Any], data: TranslationData) -> list[str]:
    issues: list[str] = []
    primary = fold(data.primary_translation)
    accepted = [fold(value) for value in expect.get("primary_any", [])]
    if accepted and primary not in accepted:
        issues.append(f"primary_translation «{data.primary_translation}» no está entre {accepted}")
    if primary in [fold(value) for value in expect.get("not_primary", [])]:
        issues.append(f"primary_translation «{data.primary_translation}» es un error conocido")
    if len(data.senses) < expect.get("min_senses", 0):
        issues.append("menos sentidos que los esperados")
    if len(data.examples) < expect.get("min_examples", 0):
        issues.append("menos ejemplos que los esperados")
    return issues


async def run_case(task: str, case: dict[str, Any], providers: Providers) -> CaseResult:
    budget = Budget(per_call_s=get_settings().llm_timeout_s)
    started = time.monotonic()
    request = {"request_id": f"eval_{case['id']}", **case["request"]}
    try:
        if task == "translate":
            translation_req = TranslationRequest.model_validate(request)
            out = await providers.translation.translate(translation_req, budget)
            issues = check_translation(case.get("expect", {}), out.data)
        else:
            exercises_req = ExercisesRequest.model_validate(request)
            batch = await providers.content.generate_exercises(exercises_req, budget)
            issues = [
                f"ítem {item.ref}: {error.code}"
                for item in batch.data.items
                for error in item.errors
            ]
            out = batch  # type: ignore[assignment]
    except ServiceError as error:
        latency = round((time.monotonic() - started) * 1000)
        return CaseResult(case["id"], task, ok=False, issues=[error.code], latency_ms=latency)
    return CaseResult(
        case_id=case["id"],
        task=task,
        ok=not issues,
        issues=issues,
        attempts=out.usage.attempts,
        latency_ms=out.usage.latency_ms,
        cost_usd=out.usage.estimated_cost_usd,
        output=out.data.model_dump(mode="json"),
    )


async def run_all(providers: Providers, only_demo: bool = False) -> list[CaseResult]:
    results: list[CaseResult] = []
    for task in ("translate", "exercises"):
        for case in load_cases(task):
            if only_demo and not case.get("in_demo"):
                continue
            results.append(await run_case(task, case, providers))
    return results


def render_report(results: list[CaseResult], model: str, prompt_versions: str) -> str:
    date = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
    passed = sum(r.ok for r in results)
    first_try = sum(r.ok and r.attempts == 1 for r in results)
    latencies = sorted(r.latency_ms for r in results)
    p50 = latencies[len(latencies) // 2] if latencies else 0
    p95 = latencies[min(len(latencies) - 1, int(len(latencies) * 0.95))] if latencies else 0
    costs = [r.cost_usd for r in results if r.cost_usd is not None]
    lines = [
        f"# Evaluación lingüística — {model}",
        "",
        f"- Fecha: {date}",
        f"- Prompts: {prompt_versions}",
        f"- Casos que pasan las comprobaciones automáticas: {passed}/{len(results)}"
        f" (al primer intento: {first_try})",
        f"- Latencia p50/p95: {p50} ms / {p95} ms",
        f"- Coste estimado total: {sum(costs):.6f} USD"
        if costs
        else "- Coste: sin precios configurados",
        "",
        "> Las comprobaciones automáticas no juzgan la naturalidad. Revisar las salidas"
        " de abajo y anotar observaciones antes de decidir (ADR-0014).",
        "",
        "| Caso | Tarea | Resultado | Intentos | Latencia | Problemas |",
        "|------|-------|-----------|----------|----------|-----------|",
    ]
    for r in results:
        issues = "; ".join(r.issues) or "—"
        mark = "ok" if r.ok else "falla"
        lines.append(
            f"| {r.case_id} | {r.task} | {mark} | {r.attempts} | {r.latency_ms} ms | {issues} |"
        )
    lines += ["", "## Salidas", ""]
    for r in results:
        output = json.dumps(r.output, ensure_ascii=False, indent=2)
        lines += [f"### {r.case_id}", "", "```json", output, "```", ""]
    return "\n".join(lines)


def main() -> int:
    try:
        settings = get_settings()
    except InvalidSettingsError as error:
        print(error, file=sys.stderr)
        return 1
    if settings.translation_provider == "demo" or settings.content_provider == "demo":
        print(
            "La evaluación necesita TRANSLATION_PROVIDER=llm y CONTENT_PROVIDER=llm "
            "(con el proveedor demo ya corre en `uv run pytest tests/eval`).",
            file=sys.stderr,
        )
        return 2
    print("Atención: esto llama al proveedor configurado y consume tokens.", file=sys.stderr)
    providers = build_providers(settings)

    async def go() -> list[CaseResult]:
        try:
            return await run_all(providers)
        finally:
            await providers.aclose()

    results = asyncio.run(go())
    model = settings.llm_model or "modelo"
    versions = (
        f"translate/{settings.prompt_version_translate}, "
        f"exercises/{settings.prompt_version_exercises}"
    )
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    slug = re.sub(r"[^A-Za-z0-9._-]+", "-", model)
    path = REPORTS_DIR / f"{datetime.now(UTC):%Y-%m-%d}-{slug}.md"
    path.write_text(render_report(results, model, versions) + "\n", encoding="utf-8")
    for r in results:
        print(f"{'ok   ' if r.ok else 'FALLA'} {r.task:9} {r.case_id:28} {r.latency_ms:6} ms")
    print(f"Informe: {path}")
    return 0 if all(r.ok for r in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())

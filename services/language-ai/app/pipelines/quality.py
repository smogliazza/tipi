"""Reglas de calidad que Pydantic no puede expresar (docs/domain/practice-and-exercises.md).

Cada función devuelve una lista de problemas en inglés (se reenvían al modelo al
regenerar) y nunca lanza: la lista vacía significa "válido".

Limitación conocida: no se detecta el idioma de cada campo (no hay un detector
confiable sin dependencias pesadas); eso se revisa en las evaluaciones manuales.
"""

import re
import unicodedata

from app.schemas.exercises import (
    CLOZE_GAP,
    ChoiceExercise,
    ClozeExercise,
    Exercise,
    ExerciseItemRequest,
    RecallExercise,
)
from app.schemas.scenarios import Scenario, ScenarioRequest
from app.schemas.translation import TranslationData, TranslationRequest

_WORD = re.compile(r"[^\W_]+(?:['\u2019][^\W_]+)*", re.UNICODE)


def fold(text: str) -> str:
    """Minúsculas y sin diacríticos, para comparar formas."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def words(text: str) -> list[str]:
    return _WORD.findall(fold(text))


def _stem(token: str) -> str:
    # Heurística simple: tolera flexiones regulares (barks, barking, ladran).
    return token if len(token) <= 3 else token[: max(3, len(token) - 2)]


def contains_form(text: str, term: str) -> bool:
    """¿Aparece `term` (o una flexión regular) en `text`?

    Para expresiones de varias palabras basta con que aparezcan la mitad o más
    (por ejemplo, «ran out of» para «run out of»). Las formas irregulares de una sola
    palabra («ran» para «run») no se reconocen: es preferible rechazar de más.
    """
    term_words = words(term)
    if not term_words:
        return False
    text_words = words(text)
    matched = sum(1 for t in term_words if any(w.startswith(_stem(t)) for w in text_words))
    needed = len(term_words) if len(term_words) == 1 else (len(term_words) + 1) // 2
    return matched >= needed


# Una pista corta: más larga ya no es "una definición breve" y suele explicar de más.
DEFINITION_MAX_CHARS = 160


def clean_definition(definition: str | None, term: str) -> str | None:
    """La definición si sirve como pista (PRD-03); si no, `None`.

    No se regenera por una definición: se descarta y la pista queda en la traducción.
    Se descarta si está vacía, es larga o contiene el término o una flexión regular
    (sería regalar la respuesta).
    """
    if definition is None:
        return None
    text = " ".join(definition.split())
    if not text or len(text) > DEFINITION_MAX_CHARS:
        return None
    if contains_form(text, term) or fold(text) == fold(term):
        return None
    return text


def clean_translation_definitions(
    req: TranslationRequest, data: TranslationData
) -> TranslationData:
    """Filtra las definiciones (en el idioma que se aprende) de la principal y de cada sentido.

    La palabra que no puede aparecer es la del idioma que se aprende: el texto buscado si se
    tradujo desde ese idioma; si no, la traducción principal o el sentido correspondiente.
    """
    from_learning = req.examples_language == req.source_language
    primary_term = req.text if from_learning else data.primary_translation
    senses = [
        sense.model_copy(
            update={
                "definition": clean_definition(
                    sense.definition, req.text if from_learning else sense.meaning
                )
            }
        )
        for sense in data.senses
    ]
    return data.model_copy(
        update={"definition": clean_definition(data.definition, primary_term), "senses": senses}
    )


def translation_issues(req: TranslationRequest, data: TranslationData) -> list[str]:
    issues: list[str] = []
    primary = fold(data.primary_translation)
    if primary == fold(req.text) and req.source_language[:2] != req.target_language[:2]:
        issues.append("primary_translation repeats the input text")
    if len(data.senses) > req.max_senses:
        issues.append(f"too many senses: at most {req.max_senses}")
    seen = {primary}
    for sense in data.senses:
        key = fold(sense.meaning)
        if key in seen:
            issues.append(
                f"sense '{sense.meaning}' repeats the primary translation or another sense"
            )
        seen.add(key)
    if len(data.examples) > req.max_examples:
        issues.append(f"too many examples: at most {req.max_examples}")
    expected = (
        req.text if req.examples_language == req.source_language else data.primary_translation
    )
    sentences: set[str] = set()
    for example in data.examples:
        if not contains_form(example.sentence, expected):
            issues.append(f"example sentence does not contain '{expected}'")
        if fold(example.sentence) == fold(example.translation):
            issues.append("example translation is identical to the sentence")
        if fold(example.sentence) in sentences:
            issues.append("duplicated example sentence")
        sentences.add(fold(example.sentence))
    return issues


def scenario_issues(req: ScenarioRequest, scenarios: list[Scenario]) -> list[str]:
    issues: list[str] = []
    if len(scenarios) != req.count:
        issues.append(f"expected exactly {req.count} scenarios, got {len(scenarios)}")
    for index, scenario in enumerate(scenarios):
        label = f"scenario {index + 1}"
        if scenario.situation_type not in req.situation_types:
            issues.append(f"{label}: situation_type is not one of {req.situation_types}")
        if len(scenario.text) > req.max_text_chars:
            issues.append(f"{label}: text longer than {req.max_text_chars} characters")
        span = scenario.target_span
        if not (0 <= span.start < span.end <= len(scenario.text)):
            issues.append(f"{label}: target_span outside the text")
        elif not contains_form(scenario.text[span.start : span.end], req.term):
            issues.append(f"{label}: target_span does not cover the term")
        if fold(scenario.text) == fold(scenario.translation):
            issues.append(f"{label}: translation is identical to the text")
    return issues


def exercise_issues(item: ExerciseItemRequest, exercises: list[Exercise]) -> list[str]:
    issues: list[str] = []
    types = [exercise.type for exercise in exercises]
    if sorted(types) != sorted(item.exercise_types):
        issues.append(f"expected one exercise per type {item.exercise_types}, got {types}")
    for exercise in exercises:
        label = exercise.type
        if isinstance(exercise, ChoiceExercise):
            ids = [option.id for option in exercise.prompt.options]
            texts = [fold(option.text) for option in exercise.prompt.options]
            if len(set(ids)) != len(ids):
                issues.append(f"{label}: option ids must be unique")
            if len(set(texts)) != len(texts):
                issues.append(f"{label}: option texts must be different")
            if ids.count(exercise.solution.correct_option_id) != 1:
                issues.append(f"{label}: correct_option_id must match exactly one option")
            if not contains_form(exercise.prompt.context, item.term):
                issues.append(f"{label}: context does not contain the term")
        elif isinstance(exercise, ClozeExercise):
            context = exercise.prompt.context
            if context.count(CLOZE_GAP) != 1 or "_____" in context:
                issues.append(f"{label}: context must contain exactly one gap '{CLOZE_GAP}'")
            elif contains_form(context.replace(CLOZE_GAP, " "), item.term):
                issues.append(f"{label}: the term must not appear outside the gap")
            answers = [fold(answer) for answer in exercise.solution.accepted_answers]
            if len(set(answers)) != len(answers):
                issues.append(f"{label}: accepted_answers must be unique")
            if not any(
                contains_form(answer, item.term) for answer in exercise.solution.accepted_answers
            ):
                issues.append(f"{label}: accepted_answers must include a form of the term")
        elif isinstance(exercise, RecallExercise):
            if fold(exercise.prompt.term) != fold(item.term):
                issues.append(f"{label}: prompt.term must be the term")
    return issues


def find_span(text: str, term: str) -> tuple[int, int] | None:
    """Posición de la primera aparición de `term` (o una flexión regular) en `text`.

    Para expresiones de varias palabras cubre desde la primera hasta la última palabra
    reconocida, siempre que estén cerca (como mucho dos palabras intercaladas por hueco).
    """
    exact = fold(text).find(fold(term))
    if exact >= 0 and len(fold(text)) == len(text):
        return exact, exact + len(term)
    term_stems = [_stem(t) for t in words(term)]
    if not term_stems:
        return None
    tokens = [(m.start(), m.end(), fold(m.group())) for m in _WORD.finditer(text)]
    for i, (start, end, token) in enumerate(tokens):
        if not token.startswith(term_stems[0]):
            continue
        last_end, next_stem, gap = end, 1, 0
        for _, t_end, t_token in tokens[i + 1 :]:
            if next_stem >= len(term_stems) or gap > 2:
                break
            if t_token.startswith(term_stems[next_stem]):
                last_end, next_stem, gap = t_end, next_stem + 1, 0
            else:
                gap += 1
        if contains_form(text[start:last_end], term):
            return start, last_end
    return None

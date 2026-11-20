from app.pipelines.quality import (
    DEFINITION_MAX_CHARS,
    clean_definition,
    clean_translation_definitions,
    contains_form,
    exercise_issues,
    find_span,
    translation_issues,
)
from app.schemas.exercises import ClozeExercise, ExerciseItemRequest
from app.schemas.translation import TranslationData, TranslationRequest


def test_contains_form_accepts_regular_inflections() -> None:
    assert contains_form("The dog barked twice.", "bark")
    assert contains_form("Los perros ladran.", "ladrar")
    assert contains_form("We ran out of milk.", "run out of")
    assert contains_form("Está CANSADÍSIMO", "cansadisimo")
    assert not contains_form("Cats meow.", "bark")
    assert not contains_form("", "bark")


def test_clean_definition_keeps_a_good_clue() -> None:
    clue = "to make the short, loud sound that a dog makes"
    assert clean_definition(f"  {clue}  ", "bark") == clue
    assert clean_definition("to  make   a\nsound", "bark") == "to make a sound"


def test_clean_definition_drops_what_gives_the_answer_away_or_is_not_a_clue() -> None:
    assert clean_definition(None, "bark") is None
    assert clean_definition("   ", "bark") is None
    # El término o una flexión regular: regalaría la respuesta.
    assert clean_definition("what a dog does when it barks", "bark") is None
    assert clean_definition("Barking is the sound of a dog", "bark") is None
    assert clean_definition("bark", "bark") is None
    # Expresiones: con la mitad de sus palabras ya se reconoce.
    assert clean_definition("to pick something from the floor", "pick up") is None
    assert clean_definition("to lift something from the floor", "pick up") is not None
    assert clean_definition("x" * (DEFINITION_MAX_CHARS + 1), "bark") is None


def test_clean_translation_definitions_checks_the_learning_language_word() -> None:
    base = {
        "primary_translation": "ladrar",
        "part_of_speech": "verb",
        "register": None,
        "examples": [],
        "source_language": "en",
        "target_language": "es",
    }
    req = TranslationRequest(
        request_id="r",
        text="bark",
        source_language="en",
        target_language="es",
        examples_language="en",
    )
    data = TranslationData(
        **base,
        source_text="bark",
        definition="the sound that a dog makes",
        senses=[
            {"meaning": "corteza", "definition": "the hard outer covering of a tree"},
            {"meaning": "ladrido", "definition": "a single bark of a dog"},
        ],
    )
    cleaned = clean_translation_definitions(req, data)
    assert cleaned.definition == "the sound that a dog makes"
    assert [s.definition for s in cleaned.senses] == ["the hard outer covering of a tree", None]

    # Del español al inglés: la palabra a ocultar es la traducción (o cada sentido).
    reverse = TranslationRequest(
        request_id="r",
        text="ladrar",
        source_language="es",
        target_language="en",
        examples_language="en",
    )
    data = TranslationData(
        **{**base, "primary_translation": "bark", "source_language": "es", "target_language": "en"},
        source_text="ladrar",
        definition="when a dog barks",
        senses=[{"meaning": "yap", "definition": "to bark in a short, high way"}],
    )
    cleaned = clean_translation_definitions(reverse, data)
    assert cleaned.definition is None
    assert cleaned.senses[0].definition == "to bark in a short, high way"


def test_find_span() -> None:
    text = "Hurry up, we're running out of time."
    start, end = find_span(text, "run out of") or (0, 0)
    assert text[start:end] == "running out of"
    assert find_span("Cats meow.", "bark") is None


def request(**changes: object) -> TranslationRequest:
    values: dict[str, object] = {
        "request_id": "r",
        "text": "bark",
        "source_language": "en",
        "target_language": "es",
        "max_senses": 2,
        "max_examples": 2,
        "examples_language": "en",
    }
    values.update(changes)
    return TranslationRequest.model_validate(values)


def data(**changes: object) -> TranslationData:
    values: dict[str, object] = {
        "source_text": "bark",
        "source_language": "en",
        "target_language": "es",
        "primary_translation": "ladrar",
        "senses": [{"meaning": "corteza"}],
        "examples": [{"sentence": "Dogs bark.", "translation": "Los perros ladran."}],
    }
    values.update(changes)
    return TranslationData.model_validate(values)


def test_translation_valid() -> None:
    assert translation_issues(request(), data()) == []


def test_translation_rules() -> None:
    assert translation_issues(request(max_senses=0), data())
    assert translation_issues(request(), data(senses=[{"meaning": "Ladrar"}]))
    assert translation_issues(request(), data(senses=[{"meaning": "a"}, {"meaning": "A"}]))
    assert translation_issues(request(), data(primary_translation="bark"))
    same = [{"sentence": "Dogs bark.", "translation": "dogs bark."}]
    assert translation_issues(request(), data(examples=same))
    assert translation_issues(request(examples_language="es"), data())  # ejemplos en inglés


def cloze(context: str, answers: list[str]) -> ClozeExercise:
    return ClozeExercise.model_validate(
        {
            "type": "cloze",
            "prompt": {"instruction": "Completá.", "context": context, "hint": None},
            "solution": {"accepted_answers": answers, "case_sensitive": False},
            "explanation": "x",
            "difficulty": 1,
        }
    )


ITEM = ExerciseItemRequest(ref="r", term="bark", meaning="ladrar", exercise_types=["cloze"])


def test_cloze_rules() -> None:
    assert exercise_issues(ITEM, [cloze("Dogs ____ at night.", ["bark"])]) == []
    assert exercise_issues(ITEM, [cloze("Dogs bark at night.", ["bark"])])  # sin hueco
    assert exercise_issues(ITEM, [cloze("Dogs ____ and ____.", ["bark"])])  # dos huecos
    assert exercise_issues(ITEM, [cloze("Dogs ____ and bark.", ["bark"])])  # término visible
    assert exercise_issues(ITEM, [cloze("Dogs ____ at night.", ["howl"])])
    assert exercise_issues(ITEM, [cloze("Dogs ____ at night.", ["bark", "Bark"])])
    assert exercise_issues(ITEM, [])  # falta el tipo pedido

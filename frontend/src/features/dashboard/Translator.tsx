import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, BookmarkPlus, CheckCircle2, ChevronDown, Languages, Target } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button, LinkButton } from '../../components/Button';
import { Alert, Badge, DemoBadge } from '../../components/Feedback';
import { TextField } from '../../components/Field';
import { useToast } from '../../components/Toasts';
import { ApiError, errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import { playSound } from '../../lib/sound/sounds';
import type { CreateVocabulary, Me, Translation } from '../../lib/api/types';
import { PART_OF_SPEECH_LABELS, REGISTER_LABELS } from '../../lib/labels';
import { languageName, useLanguages } from '../shared/useLanguages';
import { LearningLanguagePicker, PICKER_ID } from './LearningLanguagePicker';

const MAX_CHARS = 200;

type Sense = Translation['senses'][number];

/**
 * Significados entre los que se puede elegir al guardar: la traducción principal y los otros
 * sentidos. Solo yendo hacia el idioma nativo (ahí los sentidos son significados, ADR-0008).
 */
function meaningOptions(result: Translation): Sense[] {
  if (result.saveHint?.lookupDirection !== 'to_native') return [];
  const primary: Sense = {
    meaning: result.primaryTranslation,
    partOfSpeech: result.partOfSpeech ?? undefined,
    register: result.register ?? undefined,
  };
  return [primary, ...result.senses];
}

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/**
 * Cuerpo para guardar según el saveHint del backend (ADR-0008), con el significado elegido.
 * Los demás sentidos quedan como sentidos conocidos (sirven de distractores). Los ejemplos de la
 * traducción ilustran la traducción principal: con otro sentido no se guardan.
 */
function toVocabulary(result: Translation, chosen: string | null): CreateVocabulary | null {
  const hint = result.saveHint;
  if (!hint) return null;
  const toNative = hint.lookupDirection === 'to_native';
  const options = meaningOptions(result);
  const pick = options.find((option) => chosen !== null && same(option.meaning, chosen));
  const isPrimary = !pick || same(pick.meaning, result.primaryTranslation);
  return {
    term: hint.term,
    meaning: isPrimary ? hint.meaning : pick.meaning,
    learningLanguage: hint.learningLanguage,
    nativeLanguage: hint.nativeLanguage,
    lookupDirection: hint.lookupDirection,
    partOfSpeech: isPrimary ? result.partOfSpeech : (pick.partOfSpeech ?? null),
    register: isPrimary ? result.register : (pick.register ?? result.register),
    // Los sentidos están en el idioma de destino: solo son significados si el destino es el nativo.
    // Solo los campos que acepta la API para un sentido (la definición se toma de la caché, PRD-03).
    senses: toNative
      ? options
          .filter((option) => option !== (pick ?? options[0]))
          .map(({ meaning, partOfSpeech, register, note }) => ({ meaning, partOfSpeech, register, note }))
      : [],
    examples: isPrimary ? result.examples.map(({ sentence, translation }) => ({ sentence, translation })) : [],
    // El backend lo verifica contra la caché de traducciones; el cliente no decide el origen.
    origin: result.mode === 'demo' ? 'demo' : 'provider',
  };
}

/** Elegir con qué significado se guarda (y se practica) la palabra. */
function MeaningChoice({
  options,
  value,
  onChange,
  lang,
}: {
  options: Sense[];
  value: string;
  onChange: (meaning: string) => void;
  lang: string;
}) {
  return (
    <fieldset>
      <legend className="mb-1 font-sans text-base font-bold">¿Con qué significado la querés practicar?</legend>
      <p className="mb-2 text-sm text-muted">Elegí el que corresponde a donde la viste.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option, index) => (
          <label
            key={option.meaning}
            className="flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border-2 border-line bg-surface px-3 py-2 has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
          >
            <input
              type="radio"
              name="meaning"
              value={option.meaning}
              checked={same(option.meaning, value)}
              onChange={() => onChange(option.meaning)}
              className="mt-1 size-4 shrink-0 accent-[var(--tipi-accent)]"
            />
            <span>
              <span lang={lang} className="font-semibold">
                {option.meaning}
              </span>
              {option.partOfSpeech && (
                <span className="text-muted"> · {PART_OF_SPEECH_LABELS[option.partOfSpeech]}</span>
              )}
              {index === 0 && <span className="text-muted"> · la más común</span>}
              {option.note && <span className="block text-sm text-muted">{option.note}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Result({ result }: { result: Translation }) {
  const client = useQueryClient();
  const { notify } = useToast();
  const options = meaningOptions(result);
  const [chosen, setChosen] = useState(result.primaryTranslation);
  const body = toVocabulary(result, chosen);
  const [savedId, setSavedId] = useState<string | null>(result.saveHint?.alreadySavedId ?? null);
  const [justSaved, setJustSaved] = useState(false);
  // Con qué significado está guardada: lo que se acaba de guardar o, si ya existía, su detalle.
  const [savedMeaning, setSavedMeaning] = useState<string | null>(null);
  const existing = useQuery({
    queryKey: queryKeys.vocabularyItem(savedId ?? ''),
    queryFn: () => endpoints.vocabularyItem(savedId ?? ''),
    enabled: savedId !== null && savedMeaning === null && options.length > 1,
  });
  const currentMeaning = savedMeaning ?? existing.data?.meaning ?? null;
  const change = useMutation({
    mutationFn: (input: CreateVocabulary) =>
      endpoints.updateVocabulary(savedId ?? '', {
        meaning: input.meaning,
        senses: input.senses,
        examples: input.examples,
      }),
    onSuccess: (item) => {
      playSound('save');
      notify(`Ahora practicás «${item.term}» como «${item.meaning}».`);
      setSavedMeaning(item.meaning);
      void client.invalidateQueries({ queryKey: queryKeys.vocabulary });
    },
  });
  const save = useMutation({
    mutationFn: (input: CreateVocabulary) => endpoints.createVocabulary(input),
    onSuccess: (item) => {
      playSound('save');
      notify(`Guardaste «${item.term}». La vas a repasar en unos minutos.`);
      setSavedId(item.id);
      setSavedMeaning(item.meaning);
      setJustSaved(true);
      void client.invalidateQueries({ queryKey: queryKeys.vocabularyLists });
      void client.invalidateQueries({ queryKey: queryKeys.reviews });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'vocabulary_already_exists') {
        setSavedId((error.details[0]?.existingId as string | undefined) ?? null);
      }
    },
  });

  const target = result.targetLanguage;
  const learning = result.saveHint?.learningLanguage;
  return (
    <section
      aria-live="polite"
      aria-label="Resultado"
      className="animate-rise flex flex-col gap-5 rounded-[var(--radius-card)] border border-line bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6"
    >
      <div className="flex flex-col gap-2">
        <p className="text-muted" lang={result.sourceLanguage}>
          {result.sourceText}
        </p>
        <p className="font-display text-4xl font-semibold text-accent-text" lang={target}>
          {result.primaryTranslation}
        </p>
        <div className="flex flex-wrap gap-2">
          {result.partOfSpeech && <Badge>{PART_OF_SPEECH_LABELS[result.partOfSpeech]}</Badge>}
          {result.register && result.register !== 'neutral' && <Badge>{REGISTER_LABELS[result.register]}</Badge>}
          {result.mode === 'demo' && <DemoBadge />}
        </div>
      </div>

      {body && options.length > 1 ? (
        <MeaningChoice options={options} value={chosen} onChange={setChosen} lang={target} />
      ) : (
        result.senses.length > 0 && (
          <div>
            <h2 className="mb-2 font-sans text-base font-bold">Otros sentidos</h2>
            <ul className="flex flex-wrap gap-2">
              {result.senses.map((sense) => (
                <li key={sense.meaning} lang={target} className="rounded-2xl bg-surface-muted px-3 py-1.5">
                  {sense.meaning}
                  {sense.partOfSpeech && (
                    <span className="text-muted"> · {PART_OF_SPEECH_LABELS[sense.partOfSpeech]}</span>
                  )}
                  {sense.note && <span className="block text-sm text-muted">{sense.note}</span>}
                </li>
              ))}
            </ul>
          </div>
        )
      )}

      {result.examples.length > 0 && (
        <div>
          <h2 className="mb-2 font-sans text-base font-bold">Ejemplos</h2>
          <ul className="flex flex-col gap-2">
            {result.examples.map((example) => (
              <li key={example.sentence} className="rounded-2xl border-l-4 border-vivid bg-surface-muted px-4 py-2">
                <p lang={learning}>{example.sentence}</p>
                <p className="text-sm text-muted">{example.translation}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {body ? (
        savedId ? (
          <div className={`flex flex-col gap-3 rounded-2xl bg-ok-bg p-4 text-ok ${justSaved ? 'animate-pop' : ''}`}>
            <p className="flex items-center gap-2 font-display text-lg font-semibold">
              <CheckCircle2 className="size-6" aria-hidden />
              {justSaved ? '¡Guardada!' : 'Ya está en tu biblioteca.'}
            </p>
            {currentMeaning && options.length > 1 && (
              <p>
                La practicás como «<span lang={target}>{currentMeaning}</span>».
              </p>
            )}
            {change.isError && <Alert tone="error">{errorMessage(change.error)}</Alert>}
            {currentMeaning && !same(currentMeaning, body.meaning) && (
              <Button onClick={() => change.mutate(body)} busy={change.isPending} className="w-full">
                Cambiar a «{body.meaning}»
              </Button>
            )}
            {justSaved && <p>La vas a poder practicar en unos minutos.</p>}
            <div className="flex flex-wrap items-center gap-3">
              <Link to={`/app/biblioteca/${savedId}`} className="font-bold underline">
                Verla
              </Link>
              <LinkButton to="/app/practica" variant="secondary">
                <Target className="size-5" aria-hidden />
                Ir a practicar
              </LinkButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {save.isError && <Alert tone="error">{errorMessage(save.error)}</Alert>}
            <Button onClick={() => save.mutate(body)} busy={save.isPending} className="w-full">
              <BookmarkPlus className="size-6" aria-hidden />
              {options.length > 1 && !same(chosen, result.primaryTranslation)
                ? `Guardar como «${body.meaning}»`
                : 'Guardar para practicar'}
            </Button>
            <p className="text-center text-sm text-muted">
              Se guarda como «{body.term}» = «{body.meaning}».
            </p>
          </div>
        )
      ) : (
        <p className="text-muted">Para guardarla, traducí desde o hacia tu idioma.</p>
      )}
    </section>
  );
}

/** Traductor del inicio (ADR-0019): `POST /api/v1/translations` y guardar con un toque. */
export function Translator({ me }: { me: Me }) {
  const names = useLanguages().data?.data;
  const { learningLanguage, nativeLanguage } = me.preferences;
  const [toNative, setToNative] = useState(true);
  const [picking, setPicking] = useState(false);
  const [text, setText] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [source, target] = toNative ? [learningLanguage, nativeLanguage] : [nativeLanguage, learningLanguage];

  const translate = useMutation({
    mutationFn: (value: string) => endpoints.translate({ text: value, sourceLanguage: source, targetLanguage: target }),
  });

  const run = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return setFieldError('Escribí una palabra o expresión.');
    if (trimmed.length > MAX_CHARS) return setFieldError(`Máximo ${MAX_CHARS} caracteres.`);
    setFieldError(undefined);
    translate.mutate(trimmed);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    run(text);
  };

  const suggestions =
    translate.error instanceof ApiError && translate.error.code === 'demo_term_not_available'
      ? ((translate.error.details[0]?.suggestions as string[] | undefined) ?? [])
      : null;
  const sourceName = languageName(names, source);
  const targetName = languageName(names, target);
  const learningName = languageName(names, learningLanguage);
  // El diccionario demo es solo inglés → español (services/language-ai, ADR-0014).
  const demoOtherPair = !(learningLanguage === 'en' && nativeLanguage === 'es');

  // El idioma que se aprende se toca para cambiarlo; el nativo queda fijo (se cambia en Configuración).
  const learningPill = (
    <button
      type="button"
      aria-expanded={picking}
      aria-controls={PICKER_ID}
      aria-label={`Idioma que aprendés: ${learningName}. Cambiar`}
      onClick={() => setPicking((value) => !value)}
      className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-2xl border-2 border-b-4 border-accent bg-accent-soft px-3 py-1.5 font-display font-semibold text-accent-text capitalize transition-[transform,border-width] active:translate-y-0.5 active:border-b-2"
    >
      {learningName}
      <ChevronDown className={`size-5 transition-transform ${picking ? 'rotate-180' : ''}`} aria-hidden />
    </button>
  );
  const nativePill = (
    <span className="flex min-h-11 flex-1 items-center justify-center rounded-2xl bg-surface-muted px-3 py-2 text-center font-display font-semibold capitalize">
      {languageName(names, nativeLanguage)}
    </span>
  );

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={onSubmit}
        noValidate
        className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6"
      >
        <div className="flex items-center justify-center gap-2">
          {toNative ? learningPill : nativePill}
          <Button
            type="button"
            variant="secondary"
            aria-label={`Invertir: ahora de ${sourceName} a ${targetName}`}
            size="sm"
            onClick={() => {
              setToNative((value) => !value);
              translate.reset();
            }}
          >
            <ArrowLeftRight className="size-5" aria-hidden />
          </Button>
          {toNative ? nativePill : learningPill}
        </div>
        {picking && (
          <LearningLanguagePicker
            me={me}
            onChanged={() => {
              setPicking(false);
              translate.reset();
            }}
          />
        )}
        <TextField
          large
          label={`Texto a traducir (${sourceName})`}
          placeholder={demoOtherPair ? 'Escribí una palabra' : toNative ? 'Ej.: bark' : 'Ej.: ladrar'}
          autoComplete="off"
          lang={source}
          maxLength={MAX_CHARS}
          value={text}
          error={fieldError}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" busy={translate.isPending} className="w-full">
          <Languages className="size-6" aria-hidden />
          Traducir
        </Button>
      </form>

      {translate.isError &&
        (suggestions && demoOtherPair ? (
          <Alert tone="info" title="La demo solo traduce entre inglés y español">
            Con un proveedor de traducción configurado funcionan todos los idiomas.
          </Alert>
        ) : suggestions ? (
          <Alert tone="info" title="Esa palabra no está en el diccionario de la demo">
            {suggestions.length > 0 && (
              <>
                <p>Probá con alguna de estas:</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {suggestions.map((word) => (
                    <li key={word}>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setText(word);
                          run(word);
                        }}
                      >
                        {word}
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Alert>
        ) : (
          <Alert tone="error">{errorMessage(translate.error)}</Alert>
        ))}

      {translate.data && (
        <Result key={translate.data.sourceText + translate.data.targetLanguage} result={translate.data} />
      )}
    </div>
  );
}

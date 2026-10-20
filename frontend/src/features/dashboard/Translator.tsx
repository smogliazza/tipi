import { useMutation, useQueryClient } from '@tanstack/react-query';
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

/** Cuerpo para guardar según el saveHint del backend (ADR-0008). */
function toVocabulary(result: Translation): CreateVocabulary | null {
  const hint = result.saveHint;
  if (!hint) return null;
  const toNative = hint.lookupDirection === 'to_native';
  return {
    term: hint.term,
    meaning: hint.meaning,
    learningLanguage: hint.learningLanguage,
    nativeLanguage: hint.nativeLanguage,
    lookupDirection: hint.lookupDirection,
    partOfSpeech: result.partOfSpeech,
    register: result.register,
    // Los sentidos están en el idioma de destino: solo son significados si el destino es el nativo.
    senses: toNative ? result.senses : [],
    examples: result.examples.map(({ sentence, translation }) => ({ sentence, translation })),
    // El backend lo verifica contra la caché de traducciones; el cliente no decide el origen.
    origin: result.mode === 'demo' ? 'demo' : 'provider',
  };
}

function Result({ result }: { result: Translation }) {
  const client = useQueryClient();
  const { notify } = useToast();
  const body = toVocabulary(result);
  const [savedId, setSavedId] = useState<string | null>(result.saveHint?.alreadySavedId ?? null);
  const [justSaved, setJustSaved] = useState(false);
  const save = useMutation({
    mutationFn: (input: CreateVocabulary) => endpoints.createVocabulary(input),
    onSuccess: (item) => {
      playSound('save');
      notify(`Guardaste «${item.term}». La vas a repasar en unos minutos.`);
      setSavedId(item.id);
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

      {result.senses.length > 0 && (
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
              Guardar para practicar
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

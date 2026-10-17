import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/Button';
import { Alert, Badge, DemoBadge } from '../../components/Feedback';
import { TextField } from '../../components/Field';
import { useToast } from '../../components/Toasts';
import { ApiError, errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { CreateVocabulary, Me, Translation } from '../../lib/api/types';
import { PART_OF_SPEECH_LABELS, REGISTER_LABELS } from '../../lib/labels';
import { languageName, useLanguages } from '../shared/useLanguages';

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
  const save = useMutation({
    mutationFn: (input: CreateVocabulary) => endpoints.createVocabulary(input),
    onSuccess: (item) => {
      notify(`Guardaste «${item.term}». La vas a repasar en unos minutos.`);
      setSavedId(item.id);
      void client.invalidateQueries({ queryKey: queryKeys.vocabularyLists });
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
    <div className="flex flex-col gap-4 border-t border-line pt-4" aria-live="polite">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
        <p className="text-2xl font-semibold" lang={target}>
          {result.primaryTranslation}
        </p>
        {result.partOfSpeech && <span className="text-muted">{PART_OF_SPEECH_LABELS[result.partOfSpeech]}</span>}
        {result.register && result.register !== 'neutral' && <Badge>{REGISTER_LABELS[result.register]}</Badge>}
        {result.mode === 'demo' && <DemoBadge />}
      </div>

      {result.senses.length > 0 && (
        <div>
          <h3 className="font-semibold">Otros sentidos</h3>
          <ul className="mt-1 list-disc ps-6">
            {result.senses.map((sense) => (
              <li key={sense.meaning} lang={target}>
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
          <h3 className="font-semibold">Ejemplos</h3>
          <ul className="mt-1 flex flex-col gap-2">
            {result.examples.map((example) => (
              <li key={example.sentence}>
                <p lang={learning}>{example.sentence}</p>
                <p className="text-muted">{example.translation}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {body ? (
        savedId ? (
          <Alert tone="ok">
            Ya está en tu biblioteca.{' '}
            <Link to={`/app/biblioteca/${savedId}`} className="underline">
              Verla
            </Link>
          </Alert>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-muted">
              Se guarda como «{body.term}» = «{body.meaning}».
            </p>
            {save.isError && <Alert tone="error">{errorMessage(save.error)}</Alert>}
            <div>
              <Button onClick={() => save.mutate(body)} busy={save.isPending}>
                Guardar para practicar
              </Button>
            </div>
          </div>
        )
      ) : (
        <p className="text-muted">Para guardarla, traducí desde o hacia tu idioma.</p>
      )}
    </div>
  );
}

/** Traductor del panel: `POST /api/v1/translations` y guardar con un toque. */
export function Translator({ me }: { me: Me }) {
  const names = useLanguages().data?.data;
  const { learningLanguage, nativeLanguage } = me.preferences;
  const [toNative, setToNative] = useState(true);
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

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <p id="translator-direction">
            De <strong>{languageName(names, source)}</strong> a <strong>{languageName(names, target)}</strong>
          </p>
          <Button
            type="button"
            variant="secondary"
            aria-describedby="translator-direction"
            onClick={() => {
              setToNative((value) => !value);
              translate.reset();
            }}
          >
            Invertir
          </Button>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="grow">
            <TextField
              label={`Texto a traducir (${languageName(names, source)})`}
              autoComplete="off"
              lang={source}
              maxLength={MAX_CHARS}
              value={text}
              error={fieldError}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          <Button type="submit" busy={translate.isPending}>
            Traducir
          </Button>
        </div>
      </form>

      {translate.isError &&
        (suggestions ? (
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

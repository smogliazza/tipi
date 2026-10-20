import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button, LinkButton } from '../../components/Button';
import { Alert, Badge, Card, DemoBadge, ErrorState, LoadingState } from '../../components/Feedback';
import { TextField } from '../../components/Field';
import { useOnline } from '../../components/OfflineBanner';
import { PageHeading } from '../../components/PageHeading';
import { errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { AttemptResult, Me, PracticeSession, SessionItem } from '../../lib/api/types';
import { formatDateTime, formatRelative } from '../../lib/format/dates';
import { useMe } from '../session/useMe';
import { ReportExercise } from './ReportExercise';

type Grade = 'again' | 'hard' | 'good' | 'easy';

const GRADE_LABELS: Record<Grade, string> = {
  again: 'No me acordaba',
  hard: 'Me costó',
  good: 'Bien',
  easy: 'Fácil',
};

function newKey(): string {
  return crypto.randomUUID();
}

function ItemBadges({ item }: { item: SessionItem }) {
  return (
    <div className="flex flex-wrap gap-2">
      {item.origin === 'fallback' && <Badge>Ejercicio simple</Badge>}
      {item.origin === 'demo' && <DemoBadge />}
      {item.isExtraPractice && <Badge tone="info">Práctica extra: no cambia tu calendario</Badge>}
    </div>
  );
}

/** Opción múltiple y significado en contexto. */
function ChoiceExercise({ item, busy, onAnswer }: { item: SessionItem; busy: boolean; onAnswer: (a: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const name = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!selected) return setError('Elegí una opción.');
    onAnswer(selected);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <fieldset aria-describedby={error ? `${name}-error` : undefined} className="flex flex-col gap-2">
        <legend className="mb-2 text-lg font-semibold">{item.prompt.instruction}</legend>
        {item.prompt.context && (
          <p lang={item.vocabulary.learningLanguage} className="mb-2 rounded-xl bg-surface-muted px-4 py-3 text-lg">
            {item.prompt.context}
          </p>
        )}
        {(item.prompt.options ?? []).map((option) => (
          <label
            key={option.id}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-4 py-2 has-[:checked]:border-accent has-[:checked]:bg-accent-soft"
          >
            <input
              type="radio"
              name={name}
              value={option.id}
              checked={selected === option.id}
              onChange={() => {
                setSelected(option.id);
                setError(undefined);
              }}
              className="size-5 accent-[var(--tipi-accent)]"
            />
            <span lang={item.vocabulary.nativeLanguage}>{option.text}</span>
          </label>
        ))}
        {error && (
          <p id={`${name}-error`} className="text-error">
            {error}
          </p>
        )}
      </fieldset>
      <div>
        <Button type="submit" busy={busy}>
          Responder
        </Button>
      </div>
    </form>
  );
}

function ClozeExercise({ item, busy, onAnswer }: { item: SessionItem; busy: boolean; onAnswer: (a: string) => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim()) return setError('Escribí la palabra que falta.');
    onAnswer(value);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="text-lg font-semibold">{item.prompt.instruction}</p>
      <p lang={item.vocabulary.learningLanguage} className="rounded-xl bg-surface-muted px-4 py-3 text-lg">
        {item.prompt.context}
      </p>
      {item.prompt.hint && <p className="text-muted">Pista: {item.prompt.hint}</p>}
      <TextField
        label="Palabra que falta"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        lang={item.vocabulary.learningLanguage}
        value={value}
        error={error}
        onChange={(event) => {
          setValue(event.target.value);
          setError(undefined);
        }}
      />
      <div>
        <Button type="submit" busy={busy}>
          Responder
        </Button>
      </div>
    </form>
  );
}

/** Recuerdo: ver el significado y autoevaluarse (la calificación la elige la persona). */
function RecallExercise({ item, busy, onAnswer }: { item: SessionItem; busy: boolean; onAnswer: (a: string) => void }) {
  const [revealed, setRevealed] = useState(false);
  const meaningRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (revealed) meaningRef.current?.focus();
  }, [revealed]);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-lg font-semibold">{item.prompt.instruction}</p>
      <p lang={item.vocabulary.learningLanguage} className="text-3xl font-semibold">
        {item.prompt.term}
      </p>
      {!revealed ? (
        <div>
          <Button onClick={() => setRevealed(true)}>Ver el significado</Button>
        </div>
      ) : (
        <>
          <p ref={meaningRef} tabIndex={-1} lang={item.vocabulary.nativeLanguage} className="text-xl">
            Significa: <strong>{item.reveal}</strong>
          </p>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-semibold">¿Te acordabas?</legend>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(GRADE_LABELS) as Grade[]).map((grade) => (
                <Button
                  key={grade}
                  variant={grade === 'good' ? 'primary' : 'secondary'}
                  busy={busy}
                  onClick={() => onAnswer(grade)}
                >
                  {GRADE_LABELS[grade]}
                </Button>
              ))}
            </div>
          </fieldset>
        </>
      )}
    </div>
  );
}

function ResultPanel({
  item,
  result,
  me,
  onNext,
  isLast,
}: {
  item: SessionItem;
  result: AttemptResult;
  me: Me;
  onNext: () => void;
  isLast: boolean;
}) {
  const client = useQueryClient();
  const [current, setCurrent] = useState(result);
  const headingRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  const adjust = useMutation({
    mutationFn: (grade: 'hard' | 'easy') => endpoints.adjustGrade(current.attemptId, { grade }),
    onSuccess: (updated) => {
      setCurrent(updated);
      void client.invalidateQueries({ queryKey: queryKeys.reviews });
    },
  });
  return (
    <div className="flex flex-col gap-4" aria-live="polite">
      <Alert tone={current.isCorrect ? 'ok' : 'warn'}>
        <p ref={headingRef} tabIndex={-1} className="font-semibold">
          {result.feedback}
        </p>
        {!current.isCorrect && item.type !== 'recall' && (
          <p>
            La respuesta era{' '}
            <strong lang={item.type === 'cloze' ? item.vocabulary.learningLanguage : undefined}>
              {current.expected}
            </strong>
            .
          </p>
        )}
        {current.explanation && <p className="mt-1">{current.explanation}</p>}
      </Alert>
      {current.nextReviewAt && (
        <p className="text-muted">
          Próximo repaso de «{item.vocabulary.term}»: {formatRelative(current.nextReviewAt)} (
          {formatDateTime(current.nextReviewAt, me.timezone)}).
        </p>
      )}
      {current.canAdjustGrade && item.type !== 'recall' && (
        <div className="flex flex-wrap items-center gap-2">
          <span>¿Cómo te resultó?</span>
          <Button
            variant="secondary"
            aria-pressed={current.grade === 'hard'}
            busy={adjust.isPending}
            onClick={() => adjust.mutate('hard')}
          >
            Me costó
          </Button>
          <Button
            variant="secondary"
            aria-pressed={current.grade === 'easy'}
            busy={adjust.isPending}
            onClick={() => adjust.mutate('easy')}
          >
            Fácil
          </Button>
        </div>
      )}
      {adjust.isError && <Alert tone="error">{errorMessage(adjust.error)}</Alert>}
      <div>
        <Button onClick={onNext}>{isLast ? 'Ver el resumen' : 'Siguiente'}</Button>
      </div>
      <ReportExercise key={item.id} sessionItemId={item.id} alreadyReported={item.reported} />
    </div>
  );
}

function Summary({ sessionId, me, onRestart }: { sessionId: string; me: Me; onRestart: () => void }) {
  const summary = useQuery({
    queryKey: ['practice', 'summary', sessionId],
    queryFn: () => endpoints.practiceSummary(sessionId),
  });
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  if (summary.isPending) return <LoadingState label="Armando el resumen…" />;
  if (summary.isError)
    return <ErrorState message={errorMessage(summary.error)} onRetry={() => void summary.refetch()} />;
  const data = summary.data;
  return (
    <Card>
      <h2 ref={headingRef} tabIndex={-1} className="mb-2 text-xl font-semibold">
        {data.status === 'completed' ? '¡Terminaste la sesión!' : 'Terminaste antes'}
      </h2>
      <p className="mb-4 text-lg">
        Respondiste {data.answeredCount} de {data.plannedCount}
        {data.answeredCount > 0 && <> · {data.correctCount} bien</>}.
      </p>
      <ul className="flex flex-col divide-y divide-line">
        {data.items.map((item) => (
          <li key={item.vocabularyId} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <Link to={`/app/biblioteca/${item.vocabularyId}`} className="font-semibold underline">
              {item.term}
            </Link>
            <span className="text-muted">
              {!item.answered
                ? 'Sin responder'
                : item.isCorrect
                  ? `Bien${item.grade === 'easy' ? ' (fácil)' : item.grade === 'hard' ? ' (te costó)' : ''}`
                  : 'Para repasar pronto'}
              {item.nextReviewAt && !item.isExtraPractice && (
                <> · próximo repaso {formatDateTime(item.nextReviewAt, me.timezone)}</>
              )}
              {item.isExtraPractice && <> · práctica extra</>}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={onRestart}>Practicar otra vez</Button>
        <LinkButton to="/app" variant="secondary">
          Volver al inicio
        </LinkButton>
        <LinkButton to="/app/progreso" variant="secondary">
          Ver tu progreso
        </LinkButton>
      </div>
    </Card>
  );
}

function Runner({ initial, me, onRestart }: { initial: PracticeSession; me: Me; onRestart: () => void }) {
  const client = useQueryClient();
  const [session, setSession] = useState(initial);
  const [index, setIndex] = useState(() => {
    const next = initial.items.findIndex((item) => !item.answered);
    return next === -1 ? initial.items.length : next;
  });
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [done, setDone] = useState(initial.status !== 'in_progress' || index >= initial.items.length);
  // Una clave por ítem: si la red falla y se reintenta, no se duplica la respuesta.
  const keys = useRef(new Map<string, string>());
  const item = session.items[index];

  const answer = useMutation({
    mutationFn: (value: string) => {
      const current = item as SessionItem;
      const key = keys.current.get(current.id) ?? newKey();
      keys.current.set(current.id, key);
      return endpoints.answer({ sessionItemId: current.id, answer: value, idempotencyKey: key });
    },
    onSuccess: (res) => {
      setResult(res);
      void client.invalidateQueries({ queryKey: queryKeys.reviews });
      void client.invalidateQueries({ queryKey: queryKeys.vocabularyLists });
    },
  });

  const finish = useMutation({
    mutationFn: () => endpoints.finishPractice(session.id),
    onSuccess: (updated) => {
      setSession(updated);
      setDone(true);
    },
  });

  if (done || !item) return <Summary sessionId={session.id} me={me} onRestart={onRestart} />;

  const next = () => {
    const isLast = index + 1 >= session.items.length;
    setResult(null);
    answer.reset();
    if (isLast) {
      setDone(true);
    } else {
      setIndex(index + 1);
    }
  };

  const Exercise = item.type === 'cloze' ? ClozeExercise : item.type === 'recall' ? RecallExercise : ChoiceExercise;
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          Ejercicio {index + 1} de {session.items.length}
        </p>
        <ItemBadges item={item} />
      </div>
      <progress
        className="mb-6 h-2 w-full accent-[var(--tipi-accent)]"
        max={session.items.length}
        value={index + (result ? 1 : 0)}
        aria-label="Avance de la sesión"
      />
      {result ? (
        <ResultPanel
          key={item.id}
          item={item}
          result={result}
          me={me}
          onNext={next}
          isLast={index + 1 >= session.items.length}
        />
      ) : (
        <>
          <Exercise key={item.id} item={item} busy={answer.isPending} onAnswer={(value) => answer.mutate(value)} />
          {answer.isError && (
            <div className="mt-4">
              <Alert tone="error">{errorMessage(answer.error)}</Alert>
            </div>
          )}
        </>
      )}
      <div className="mt-6 border-t border-line pt-4">
        <Button variant="ghost" busy={finish.isPending} onClick={() => finish.mutate()}>
          Terminar ahora
        </Button>
      </div>
    </Card>
  );
}

function StartPanel({ me, onStarted }: { me: Me; onStarted: (session: PracticeSession) => void }) {
  const online = useOnline();
  const [includeExtra, setIncludeExtra] = useState(false);
  const start = useMutation({
    mutationFn: () => endpoints.startPractice({ includeExtra }),
    onSuccess: (envelope) => {
      if (envelope.session) onStarted(envelope.session);
    },
  });
  const nothing = start.data && !start.data.session ? start.data : null;
  return (
    <Card>
      <h2 className="mb-2 text-xl font-semibold">Practicar</h2>
      <p className="mb-4 text-muted">
        Hasta {me.preferences.sessionSize} palabras de las que te tocan repasar, las más atrasadas primero. Podés
        cambiar la cantidad en{' '}
        <Link to="/app/configuracion" className="text-accent underline">
          Configuración
        </Link>
        .
      </p>
      <label className="mb-4 flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          checked={includeExtra}
          onChange={(event) => setIncludeExtra(event.target.checked)}
          className="size-5 accent-[var(--tipi-accent)]"
        />
        Si hay pocas, completar con palabras que vencen pronto (no cambia su calendario)
      </label>
      {nothing && (
        <div className="mb-4">
          <Alert tone="info" title="No tenés palabras para repasar ahora">
            {nothing.nextDueAt
              ? `La próxima vence ${formatRelative(nothing.nextDueAt)} (${formatDateTime(nothing.nextDueAt, me.timezone)}).`
              : 'Guardá palabras desde el traductor para empezar.'}
          </Alert>
        </div>
      )}
      {start.isError && (
        <div className="mb-4">
          <Alert tone="error">{errorMessage(start.error)}</Alert>
        </div>
      )}
      {!online && (
        <div className="mb-4">
          <Alert tone="warn" title="Para practicar necesitás conexión">
            Cada respuesta actualiza tu calendario de repasos en el servidor. Mientras tanto, podés mirar tu biblioteca.
          </Alert>
        </div>
      )}
      <Button onClick={() => start.mutate()} busy={start.isPending} disabled={!online}>
        {start.isPending ? 'Preparando ejercicios…' : 'Empezar'}
      </Button>
    </Card>
  );
}

/** `/app/practica`: retoma la sesión en curso o arma una nueva. */
export function PracticePage() {
  const me = useMe().data;
  const online = useOnline();
  // Se consulta una vez al entrar: la sesión retomada no se desmonta mientras se responde.
  const current = useQuery({
    queryKey: queryKeys.currentPractice,
    queryFn: endpoints.currentPractice,
    staleTime: Infinity,
    gcTime: 0, // al volver a la página se consulta de nuevo
    refetchOnWindowFocus: false,
  });
  const [started, setStarted] = useState<PracticeSession | null>(null);
  const [resumeDismissed, setResumeDismissed] = useState(false);
  if (!me) return null;
  const session = started ?? (resumeDismissed ? null : (current.data?.session ?? null));
  const restart = () => {
    setStarted(null);
    setResumeDismissed(true);
  };
  return (
    <>
      <PageHeading title="Practicar" />
      {session ? (
        <Runner key={session.id} initial={session} me={me} onRestart={restart} />
      ) : current.isPending ? (
        <LoadingState />
      ) : current.isError && online ? (
        <ErrorState message={errorMessage(current.error)} onRetry={() => void current.refetch()} />
      ) : (
        <StartPanel me={me} onStarted={setStarted} />
      )}
    </>
  );
}

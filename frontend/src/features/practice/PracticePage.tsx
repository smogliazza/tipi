import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, PartyPopper, Sparkles, Star, Target, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button, LinkButton } from '../../components/Button';
import { Alert, Badge, Card, DemoBadge, ErrorState, LoadingState } from '../../components/Feedback';
import { TextField } from '../../components/Field';
import { useOnline } from '../../components/OfflineBanner';
import { PageHeading } from '../../components/PageHeading';
import { SoundToggle } from '../../components/SoundToggle';
import { errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { AttemptResult, Me, PracticeSession, SessionItem } from '../../lib/api/types';
import { formatDateTime, formatRelative } from '../../lib/format/dates';
import { playSound } from '../../lib/sound/sounds';
import { NotificationInvite } from '../notifications/NotificationInvite';
import { useMe } from '../session/useMe';
import { LanguageChips } from '../shared/LanguageChips';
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
      <fieldset aria-describedby={error ? `${name}-error` : undefined} className="flex flex-col gap-3">
        <legend className="mb-3 font-display text-xl font-semibold">{item.prompt.instruction}</legend>
        {item.prompt.context && (
          <p
            lang={item.vocabulary.learningLanguage}
            className="mb-1 rounded-2xl rounded-tl-sm bg-surface-muted px-4 py-3 text-xl"
          >
            {item.prompt.context}
          </p>
        )}
        {(item.prompt.options ?? []).map((option, index) => (
          <label
            key={option.id}
            className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 border-b-4 border-line bg-surface px-4 py-2 text-lg transition-colors hover:bg-surface-muted has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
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
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-xl border-2 border-line font-display text-sm font-bold text-muted"
            >
              {String.fromCharCode(65 + index)}
            </span>
            <span lang={item.vocabulary.nativeLanguage} className="font-semibold">
              {option.text}
            </span>
          </label>
        ))}
        {error && (
          <p id={`${name}-error`} className="font-semibold text-error">
            {error}
          </p>
        )}
      </fieldset>
      <Button type="submit" busy={busy} className="w-full">
        Responder
      </Button>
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
      <p className="font-display text-xl font-semibold">{item.prompt.instruction}</p>
      <p
        lang={item.vocabulary.learningLanguage}
        className="rounded-2xl rounded-tl-sm bg-surface-muted px-4 py-3 text-xl"
      >
        {item.prompt.context}
      </p>
      {item.prompt.hint && <p className="text-muted">Pista: {item.prompt.hint}</p>}
      <TextField
        large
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
      <Button type="submit" busy={busy} className="w-full">
        Responder
      </Button>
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
      <p className="font-display text-xl font-semibold">{item.prompt.instruction}</p>
      <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border-2 border-b-4 border-line bg-surface-muted px-4 py-6 text-center">
        <p
          lang={item.vocabulary.learningLanguage}
          data-testid="recall-term"
          className="font-display text-4xl font-semibold"
        >
          {item.prompt.term}
        </p>
        {revealed && (
          <p
            ref={meaningRef}
            tabIndex={-1}
            lang={item.vocabulary.nativeLanguage}
            className="animate-pop text-2xl text-accent-text"
          >
            Significa: <strong>{item.reveal}</strong>
          </p>
        )}
      </div>
      {!revealed ? (
        <Button onClick={() => setRevealed(true)} className="w-full">
          <Eye className="size-6" aria-hidden />
          Ver el significado
        </Button>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-display text-lg font-semibold">¿Te acordabas?</legend>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(GRADE_LABELS) as Grade[]).map((grade) => (
              <Button
                key={grade}
                variant={grade === 'good' ? 'primary' : grade === 'easy' ? 'reward' : 'secondary'}
                busy={busy}
                onClick={() => onAnswer(grade)}
              >
                {GRADE_LABELS[grade]}
              </Button>
            ))}
          </div>
        </fieldset>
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
      <div
        role="status"
        className={`animate-pop rounded-[var(--radius-card)] px-5 py-4 ${current.isCorrect ? 'bg-ok-bg text-ok' : 'bg-warn-bg text-warn'}`}
      >
        <div className="flex items-center gap-3">
          {current.isCorrect ? (
            <PartyPopper className="size-8 shrink-0" aria-hidden />
          ) : (
            <Sparkles className="size-8 shrink-0" aria-hidden />
          )}
          <p ref={headingRef} tabIndex={-1} className="font-display text-2xl font-semibold">
            {result.feedback}
          </p>
        </div>
        {!current.isCorrect && item.type !== 'recall' && (
          <p>
            La respuesta era{' '}
            <strong lang={item.type === 'cloze' ? item.vocabulary.learningLanguage : undefined}>
              {current.expected}
            </strong>
            .
          </p>
        )}
        {current.explanation && <p className="mt-2">{current.explanation}</p>}
      </div>
      {current.nextReviewAt && (
        <p className="text-muted">
          Próximo repaso de «{item.vocabulary.term}»: {formatRelative(current.nextReviewAt)} (
          {formatDateTime(current.nextReviewAt, me.timezone)}).
        </p>
      )}
      {current.canAdjustGrade && item.type !== 'recall' && (
        <div className="grid grid-cols-2 items-center gap-2 sm:flex">
          <span className="col-span-2 font-semibold sm:mr-2">¿Cómo te resultó?</span>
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
      <Button onClick={onNext} className="w-full">
        {isLast ? 'Ver el resumen' : 'Siguiente'}
      </Button>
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
  const celebrated = useRef(false);
  const completed = summary.data?.status === 'completed';
  useEffect(() => {
    if (!completed || celebrated.current) return;
    celebrated.current = true;
    playSound('complete');
  }, [completed]);
  if (summary.isPending) return <LoadingState label="Armando el resumen…" />;
  if (summary.isError)
    return <ErrorState message={errorMessage(summary.error)} onRetry={() => void summary.refetch()} />;
  const data = summary.data;
  // Estrellas según los aciertos de lo respondido (solo con lo que informa el backend).
  const ratio = data.answeredCount > 0 ? data.correctCount / data.answeredCount : 0;
  const stars = data.answeredCount === 0 ? 0 : ratio >= 0.9 ? 3 : ratio >= 0.6 ? 2 : 1;
  return (
    <>
      <Card>
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex gap-1" role="img" aria-label={`${stars} de 3 estrellas`}>
            {[1, 2, 3].map((value) => (
              <Star
                key={value}
                aria-hidden
                className={`size-12 ${value <= stars ? 'animate-pop fill-sun text-sun' : 'text-line'}`}
                style={{ animationDelay: `${value * 120}ms` }}
              />
            ))}
          </div>
          <h2 ref={headingRef} tabIndex={-1} className="font-display text-3xl font-semibold outline-none">
            {data.status === 'completed' ? '¡Terminaste la sesión!' : 'Terminaste antes'}
          </h2>
          <p className="text-lg">
            Respondiste {data.answeredCount} de {data.plannedCount}
            {data.answeredCount > 0 && <> · {data.correctCount} bien</>}.
          </p>
        </div>
        <ul className="mt-5 flex flex-col gap-2">
          {data.items.map((item) => (
            <li
              key={item.vocabularyId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-muted px-4 py-3"
            >
              <Link
                to={`/app/biblioteca/${item.vocabularyId}`}
                className="flex items-center gap-2 font-display text-lg font-semibold"
              >
                {item.answered && item.isCorrect && <CheckCircle2 className="size-5 text-accent-text" aria-hidden />}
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
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button onClick={onRestart}>Practicar otra vez</Button>
          <LinkButton to="/app" variant="secondary">
            Volver a traducir
          </LinkButton>
          <LinkButton to="/app/progreso" variant="secondary">
            Ver tu progreso
          </LinkButton>
        </div>
      </Card>
      {data.answeredCount > 0 && <NotificationInvite me={me} />}
    </>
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
      playSound(res.isCorrect ? 'correct' : 'incorrect');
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
  const doneCount = index + (result ? 1 : 0);
  return (
    <Card>
      <div className="mb-4 flex items-center gap-3">
        <Button
          variant="ghost"
          busy={finish.isPending}
          onClick={() => finish.mutate()}
          aria-label="Terminar ahora"
          title="Terminar ahora"
          className="text-muted"
        >
          <X className="size-6" aria-hidden />
        </Button>
        <div
          role="progressbar"
          aria-label="Avance de la sesión"
          aria-valuemin={0}
          aria-valuemax={session.items.length}
          aria-valuenow={doneCount}
          className="h-4 flex-1 overflow-hidden rounded-full bg-surface-muted"
        >
          <div
            className="h-full rounded-full bg-vivid transition-[width] duration-500"
            style={{ width: `${(doneCount / session.items.length) * 100}%` }}
          />
        </div>
        <SoundToggle />
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-muted">
          Ejercicio {index + 1} de {session.items.length}
        </p>
        <ItemBadges item={item} />
      </div>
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
    </Card>
  );
}

function StartPanel({ me, onStarted }: { me: Me; onStarted: (session: PracticeSession) => void }) {
  const online = useOnline();
  // Idioma a practicar (ADR-0020): por defecto el que se aprende; `null` = todos.
  const [language, setLanguage] = useState<string | null>(me.preferences.learningLanguage);
  const all = useQuery({ queryKey: queryKeys.reviewSummary, queryFn: () => endpoints.reviewSummary() });
  const byLanguage = all.data?.byLanguage ?? [];
  // Con palabras en un solo idioma (o en uno sin palabras) no hay nada que elegir: se practica todo.
  const chosen = byLanguage.some((row) => row.learningLanguage === language) && byLanguage.length > 1 ? language : null;
  const summary = useQuery({
    queryKey: queryKeys.reviewSummaryFor(chosen),
    queryFn: () => endpoints.reviewSummary(chosen ?? undefined),
    enabled: chosen !== null,
    placeholderData: (previous) => previous,
  });
  const due = chosen === null ? all.data?.dueNow : summary.data?.dueNow;
  const [includeExtra, setIncludeExtra] = useState(false);
  const start = useMutation({
    mutationFn: () => endpoints.startPractice({ includeExtra, learningLanguage: chosen ?? undefined }),
    onSuccess: (envelope) => {
      if (envelope.session) {
        playSound('start');
        onStarted(envelope.session);
      }
    },
  });
  const nothing = start.data && !start.data.session ? start.data : null;
  return (
    <Card>
      <div className="mb-5 flex flex-col items-center gap-3 text-center">
        <span className="grid size-20 place-items-center rounded-full bg-orange-soft text-orange-text">
          <Target className="size-10" aria-hidden />
        </span>
        <h2 className="font-display text-2xl font-semibold">
          {due === undefined
            ? 'Tus palabras te esperan'
            : due === 0
              ? '¡Todo al día!'
              : due === 1
                ? 'Tenés 1 palabra para practicar'
                : `Tenés ${due} palabras para practicar`}
        </h2>
        <LanguageChips
          label="Idioma a practicar"
          byLanguage={byLanguage}
          value={chosen}
          onChange={(value) => {
            setLanguage(value);
            start.reset();
          }}
          count="dueNow"
        />
        <p className="text-muted">
          Hasta {me.preferences.sessionSize} por sesión.{' '}
          <Link to="/app/configuracion" className="font-bold text-accent-text underline">
            Cambiar
          </Link>
        </p>
      </div>
      <label className="mb-4 flex min-h-11 items-center gap-3 rounded-2xl bg-surface-muted px-4 py-2">
        <input
          type="checkbox"
          checked={includeExtra}
          onChange={(event) => setIncludeExtra(event.target.checked)}
          className="size-5 accent-[var(--tipi-accent)]"
        />
        <span>
          Si son pocas, completar con palabras que vencen pronto{' '}
          <span className="text-sm text-muted">(no cambia su calendario)</span>
        </span>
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
      <Button onClick={() => start.mutate()} busy={start.isPending} disabled={!online} className="w-full">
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
      ) : current.isPending && online ? (
        // Sin conexión no se espera la sesión en curso (sus reintentos quedan en pausa): se
        // muestra enseguida por qué no se puede practicar.
        <LoadingState />
      ) : current.isError && online ? (
        <ErrorState message={errorMessage(current.error)} onRetry={() => void current.refetch()} />
      ) : (
        <StartPanel me={me} onStarted={setStarted} />
      )}
    </>
  );
}

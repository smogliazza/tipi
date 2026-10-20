import { useQuery } from '@tanstack/react-query';
import { Award, Flame, Lock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Card, ErrorState, LoadingState } from '../../components/Feedback';
import { PageHeading } from '../../components/PageHeading';
import { errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { Progress } from '../../lib/api/types';
import { LanguageChips } from '../shared/LanguageChips';

const STATUSES = [
  ['new', 'Nuevas', 'bg-info-bg text-info'],
  ['learning', 'Aprendiendo', 'bg-orange-soft text-orange-text'],
  ['reviewing', 'Repasando', 'bg-sun-soft text-ink'],
  ['mastered', 'Dominadas', 'bg-ok-bg text-ok'],
] as const;

function days(count: number): string {
  return `${count} ${count === 1 ? 'día' : 'días'}`;
}

function dayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

function intensity(attempts: number): string {
  if (attempts === 0) return 'bg-surface-muted';
  if (attempts < 5) return 'bg-vivid/40';
  if (attempts < 15) return 'bg-vivid/70';
  return 'bg-vivid';
}

/** Actividad de 8 semanas: cuadrícula visual con el detalle de cada día para lectores de pantalla. */
function Activity({ progress }: { progress: Progress }) {
  return (
    <Card>
      <h2 className="mb-1 text-xl font-semibold">Actividad</h2>
      <p className="mb-4 text-muted">
        {progress.activeDays === 0
          ? 'Todavía no practicaste en las últimas 8 semanas.'
          : `Practicaste ${days(progress.activeDays)} en las últimas 8 semanas.`}
      </p>
      <ol aria-label="Actividad por día, últimas 8 semanas" className="grid grid-cols-14 gap-1 sm:max-w-md">
        {progress.activity.map((day) => (
          <li
            key={day.date}
            className={`aspect-square rounded-sm ${intensity(day.attempts)}`}
            title={`${dayLabel(day.date)}: ${day.attempts} repasos`}
          >
            <span className="sr-only">
              {dayLabel(day.date)}:{' '}
              {day.attempts === 0 ? 'sin práctica' : `${day.attempts} repasos, ${day.correct} bien`}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/**
 * `/app/progreso`: palabras por estado, actividad, racha (si está activada) e hitos. Sin comparaciones.
 * Con palabras en varios idiomas, se puede ver uno solo; racha e hitos son siempre de todos (ADR-0020).
 */
export function ProgressPage() {
  const [language, setLanguage] = useState<string | null>(null);
  const summary = useQuery({ queryKey: queryKeys.reviewSummary, queryFn: () => endpoints.reviewSummary() });
  const progress = useQuery({
    queryKey: queryKeys.progress(language),
    queryFn: () => endpoints.progress(language ?? undefined),
    placeholderData: (previous) => previous,
  });
  return (
    <>
      <PageHeading title="Tu progreso" />
      <LanguageChips
        label="Idioma"
        byLanguage={summary.data?.byLanguage ?? []}
        value={language}
        onChange={setLanguage}
        count="totalWords"
      />
      {progress.isPending ? (
        <LoadingState />
      ) : progress.isError ? (
        <ErrorState message={errorMessage(progress.error)} onRetry={() => void progress.refetch()} />
      ) : (
        <>
          <Card>
            <h2 className="mb-3 text-xl font-semibold">Tus palabras</h2>
            {progress.data.totalWords === 0 ? (
              <p>
                Todavía no guardaste palabras.{' '}
                <Link to="/app" className="text-accent-text underline">
                  Traducí una y guardala
                </Link>
                .
              </p>
            ) : (
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {STATUSES.map(([status, label, tone]) => (
                  <div key={status} className={`rounded-2xl px-4 py-3 ${tone}`}>
                    <dt className="font-semibold">{label}</dt>
                    <dd className="font-display text-3xl font-semibold">{progress.data.byStatus[status]}</dd>
                  </div>
                ))}
              </dl>
            )}
            {progress.data.archived > 0 && (
              <p className="mt-3 text-muted">Además, {progress.data.archived} archivadas.</p>
            )}
          </Card>

          {progress.data.streak && (
            <Card className="flex items-center gap-4">
              <span className="grid size-16 shrink-0 place-items-center rounded-full bg-orange-soft text-orange-text">
                <Flame className="size-9" aria-hidden />
              </span>
              <div>
                <h2 className="mb-1 text-xl font-semibold">Racha</h2>
                <p className="text-lg">
                  {progress.data.streak.current === 0
                    ? 'Hoy es un buen día para empezar una racha.'
                    : `${progress.data.streak.current} ${progress.data.streak.current === 1 ? 'día seguido' : 'días seguidos'} practicando.`}
                </p>
                <p className="text-muted">Tu mejor racha: {days(progress.data.streak.longest)}.</p>
                <p className="mt-2 text-sm text-muted">
                  Podés desactivar las rachas en{' '}
                  <Link to="/app/configuracion" className="underline">
                    Configuración
                  </Link>
                  .
                </p>
              </div>
            </Card>
          )}

          <Activity progress={progress.data} />

          <Card>
            <h2 className="mb-3 text-xl font-semibold">Hitos</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {progress.data.milestones.map((milestone) => (
                <li
                  key={milestone.key}
                  className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${milestone.achieved ? 'bg-sun-soft' : 'bg-surface-muted text-muted'}`}
                >
                  <span
                    className={`grid size-10 shrink-0 place-items-center rounded-full ${milestone.achieved ? 'bg-sun text-on-bright' : 'bg-surface text-muted'}`}
                  >
                    {milestone.achieved ? (
                      <Award className="size-6" aria-hidden />
                    ) : (
                      <Lock className="size-5" aria-hidden />
                    )}
                  </span>
                  <span className="font-semibold">
                    {milestone.title}
                    <span className="sr-only">{milestone.achieved ? ' (logrado)' : ' (pendiente)'}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}

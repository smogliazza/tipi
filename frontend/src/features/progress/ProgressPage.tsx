import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Card, ErrorState, LoadingState } from '../../components/Feedback';
import { PageHeading } from '../../components/PageHeading';
import { errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { Progress } from '../../lib/api/types';
const STATUSES = [
  ['new', 'Nuevas'],
  ['learning', 'Aprendiendo'],
  ['reviewing', 'Repasando'],
  ['mastered', 'Dominadas'],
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
  if (attempts < 5) return 'bg-accent/40';
  if (attempts < 15) return 'bg-accent/70';
  return 'bg-accent';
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

/** `/app/progreso`: palabras por estado, actividad, racha (si está activada) e hitos. Sin comparaciones. */
export function ProgressPage() {
  const progress = useQuery({ queryKey: queryKeys.progress, queryFn: endpoints.progress });
  return (
    <>
      <PageHeading title="Tu progreso" />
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
                <Link to="/app" className="text-accent underline">
                  Traducí una y guardala
                </Link>
                .
              </p>
            ) : (
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {STATUSES.map(([status, label]) => (
                  <div key={status} className="rounded-xl bg-surface-muted px-4 py-3">
                    <dt className="text-muted">{label}</dt>
                    <dd className="text-2xl font-semibold">{progress.data.byStatus[status]}</dd>
                  </div>
                ))}
              </dl>
            )}
            {progress.data.archived > 0 && (
              <p className="mt-3 text-muted">Además, {progress.data.archived} archivadas.</p>
            )}
          </Card>

          {progress.data.streak && (
            <Card>
              <h2 className="mb-2 text-xl font-semibold">Racha</h2>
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
            </Card>
          )}

          <Activity progress={progress.data} />

          <Card>
            <h2 className="mb-3 text-xl font-semibold">Hitos</h2>
            <ul className="flex flex-col gap-2">
              {progress.data.milestones.map((milestone) => (
                <li key={milestone.key} className={milestone.achieved ? '' : 'text-muted'}>
                  <span aria-hidden="true">{milestone.achieved ? '★ ' : '☆ '}</span>
                  {milestone.title}
                  <span className="sr-only">{milestone.achieved ? ' (logrado)' : ' (pendiente)'}</span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}

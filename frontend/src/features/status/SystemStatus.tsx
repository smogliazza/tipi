import { useQuery } from '@tanstack/react-query';
import { getLiveness, getReadiness, type Readiness } from '../../lib/api/health';

type Tone = 'ok' | 'warn' | 'error' | 'neutral';

interface StatusRow {
  label: string;
  value: string;
  tone: Tone;
}

const DATABASE_TEXT: Record<Readiness['checks']['database'], [string, Tone]> = {
  ok: ['Conectada', 'ok'],
  error: ['Sin conexión', 'error'],
};

const LANGUAGE_SERVICE_TEXT: Record<Readiness['checks']['languageService'], [string, Tone]> = {
  ok: ['Conectado', 'ok'],
  unreachable: ['Sin respuesta', 'warn'],
  unauthorized: ['Token interno inválido', 'error'],
};

const PROVIDER_MODE_TEXT: Record<Readiness['checks']['languageProviderMode'], [string, Tone]> = {
  demo: ['Modo demo', 'neutral'],
  live: ['Proveedor real', 'ok'],
  unknown: ['Desconocido', 'warn'],
};

function rowsFor(readiness: Readiness): StatusRow[] {
  const [database, databaseTone] = DATABASE_TEXT[readiness.checks.database];
  const [language, languageTone] = LANGUAGE_SERVICE_TEXT[readiness.checks.languageService];
  const [mode, modeTone] = PROVIDER_MODE_TEXT[readiness.checks.languageProviderMode];
  return [
    { label: 'Base de datos', value: database, tone: databaseTone },
    { label: 'Servicio lingüístico', value: language, tone: languageTone },
    { label: 'Proveedores de traducción e IA', value: mode, tone: modeTone },
  ];
}

/**
 * Página de estado de la Fase 1: consulta /api/v1/health y /api/v1/health/ready
 * a través del proxy de Vite. No simula datos: si la API no responde, lo dice.
 */
export function SystemStatus() {
  const liveness = useQuery({ queryKey: ['health', 'live'], queryFn: getLiveness, retry: false });
  const readiness = useQuery({
    queryKey: ['health', 'ready'],
    queryFn: getReadiness,
    retry: false,
    enabled: liveness.isSuccess,
  });

  const isLoading = liveness.isPending || (liveness.isSuccess && readiness.isPending);
  const refetchAll = (): void => {
    void liveness.refetch().then(() => readiness.refetch());
  };

  return (
    <section className="card" aria-labelledby="status-title" aria-busy={isLoading}>
      <h2 id="status-title">Estado del sistema</h2>
      <p className="muted">
        Esta página comprueba que la interfaz, la API y sus dependencias están conectadas. Las funciones de la
        aplicación llegan en las próximas fases.
      </p>

      <div aria-live="polite">
        {isLoading && <p>Consultando…</p>}

        {liveness.isError && (
          <div className="notice notice-error" role="alert">
            <p>No pudimos conectarnos con la API. ¿Está levantado el backend?</p>
          </div>
        )}

        {liveness.isSuccess && (
          <dl className="status-list">
            <div className="status-row">
              <dt>API</dt>
              <dd>
                <span className="badge badge-ok">Funcionando</span>
              </dd>
            </div>
            {readiness.isError && (
              <div className="status-row">
                <dt>Dependencias</dt>
                <dd>
                  <span className="badge badge-error">No se pudieron consultar</span>
                </dd>
              </div>
            )}
            {readiness.isSuccess &&
              rowsFor(readiness.data).map((row) => (
                <div className="status-row" key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>
                    <span className={`badge badge-${row.tone}`}>{row.value}</span>
                  </dd>
                </div>
              ))}
          </dl>
        )}
      </div>

      {!isLoading && (
        <button
          type="button"
          className="button"
          onClick={refetchAll}
          disabled={liveness.isFetching || readiness.isFetching}
        >
          Volver a comprobar
        </button>
      )}
    </section>
  );
}

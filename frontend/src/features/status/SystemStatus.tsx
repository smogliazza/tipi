import { useQuery } from '@tanstack/react-query';
import { Button } from '../../components/Button';
import { Alert, Badge, Card, LoadingState } from '../../components/Feedback';
import { getLiveness, getReadiness, type Readiness } from '../../lib/api/health';

type Tone = 'ok' | 'warn' | 'error' | 'info';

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
  demo: ['Modo demo', 'info'],
  live: ['Proveedor real', 'ok'],
  unknown: ['Desconocido', 'warn'],
};

function Row({ label, value, tone }: { label: string; value: string; tone: Tone }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3">
      <dt className="font-semibold">{label}</dt>
      <dd>
        <Badge tone={tone}>{value}</Badge>
      </dd>
    </div>
  );
}

/** Diagnóstico: consulta /api/v1/health y /api/v1/health/ready. No simula datos. */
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
    <Card>
      <p className="text-muted">Comprueba que la interfaz, la API y sus dependencias están conectadas.</p>
      <div aria-live="polite" aria-busy={isLoading} className="mt-4">
        {isLoading && <LoadingState label="Consultando…" />}
        {liveness.isError && <Alert tone="error">No pudimos conectarnos con la API. ¿Está levantado el backend?</Alert>}
        {liveness.isSuccess && (
          <dl>
            <Row label="API" value="Funcionando" tone="ok" />
            {readiness.isError && <Row label="Dependencias" value="No se pudieron consultar" tone="error" />}
            {readiness.isSuccess && (
              <>
                <Row label="Base de datos" {...pair(DATABASE_TEXT[readiness.data.checks.database])} />
                <Row
                  label="Servicio lingüístico"
                  {...pair(LANGUAGE_SERVICE_TEXT[readiness.data.checks.languageService])}
                />
                <Row
                  label="Proveedores de traducción e IA"
                  {...pair(PROVIDER_MODE_TEXT[readiness.data.checks.languageProviderMode])}
                />
              </>
            )}
          </dl>
        )}
      </div>
      {!isLoading && (
        <Button
          variant="secondary"
          className="mt-4"
          onClick={refetchAll}
          disabled={liveness.isFetching || readiness.isFetching}
        >
          Volver a comprobar
        </Button>
      )}
    </Card>
  );
}

function pair([value, tone]: [string, Tone]): { value: string; tone: Tone } {
  return { value, tone };
}

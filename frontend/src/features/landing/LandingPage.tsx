import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, buttonClass, LinkButton } from '../../components/Button';
import { Alert, Card, ErrorState, LoadingState } from '../../components/Feedback';
import { API_BASE_URL, errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import { detectTimeZone } from '../../lib/format/dates';
import { AUTH_ERROR_MESSAGES } from '../../lib/labels';
import { useMe } from '../session/useMe';

const STEPS = [
  { title: 'Traducí', text: 'Buscá una palabra o expresión que te cruzaste hoy.' },
  { title: 'Entendé', text: 'Mirá sus sentidos y ejemplos en contexto.' },
  { title: 'Guardá', text: 'Sumala a tu biblioteca con un toque.' },
  { title: 'Practicá', text: 'Ejercicios breves justo antes de que se te olvide.' },
];

function SignIn() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const providers = useQuery({ queryKey: queryKeys.providers, queryFn: endpoints.providers });
  const demo = useMutation({
    // La cuenta demo nace en UTC: se ajusta a la zona del navegador para mostrar bien las fechas.
    mutationFn: async () => {
      const me = await endpoints.startDemo();
      const timezone = detectTimeZone();
      return timezone === me.timezone ? me : endpoints.updateMe({ timezone });
    },
    onSuccess: (me) => {
      client.setQueryData(queryKeys.me, me);
      void navigate('/app');
    },
  });

  if (providers.isPending) {
    return <LoadingState label="Consultando opciones de ingreso…" />;
  }
  if (providers.isError) {
    return <ErrorState message={errorMessage(providers.error)} onRetry={() => void providers.refetch()} />;
  }
  const { google, demo: demoEnabled } = providers.data;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        {google && (
          // Navegación completa: el backend redirige a Google y vuelve a /app.
          <a href={`${API_BASE_URL}/auth/google/start?returnTo=/app`} className={buttonClass('primary')}>
            Continuar con Google
          </a>
        )}
        {demoEnabled && (
          <Button variant={google ? 'secondary' : 'primary'} onClick={() => demo.mutate()} busy={demo.isPending}>
            Probar la demo
          </Button>
        )}
      </div>
      {!google && (
        <Alert tone="warn" title="El inicio de sesión con Google no está configurado en este servidor.">
          {demoEnabled
            ? 'Mientras tanto, podés probar TIPI con una cuenta de demostración.'
            : 'Pedile a quien administra el servidor que configure las credenciales de Google.'}
        </Alert>
      )}
      {demoEnabled && (
        <p className="text-sm text-muted">
          La demo crea una cuenta temporal con palabras de ejemplo, marcada como «Modo demo». Se borra a las 24 horas y
          sus datos no pasan a una cuenta real.
        </p>
      )}
      {demo.isError && <Alert tone="error">{errorMessage(demo.error)}</Alert>}
    </div>
  );
}

export function LandingPage() {
  const me = useMe();
  const [params] = useSearchParams();
  const authError = params.get('authError');
  const authErrorMessage = authError ? (AUTH_ERROR_MESSAGES[authError] ?? AUTH_ERROR_MESSAGES.provider_error) : null;

  useEffect(() => {
    document.title = 'TIPI · Traducí algo hoy. Practicalo para recordarlo.';
  }, []);

  return (
    <>
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <p className="text-lg font-extrabold tracking-widest text-accent">TIPI</p>
      </header>
      <main id="main" className="mx-auto flex max-w-5xl flex-col gap-10 px-4 pb-16">
        <section className="flex flex-col gap-6 pt-6 sm:pt-12" aria-labelledby="hero-title">
          <h1 id="hero-title" className="max-w-3xl text-4xl leading-tight font-extrabold sm:text-5xl">
            Traducí algo hoy. Practicalo para recordarlo.
          </h1>
          <p className="max-w-2xl text-lg text-muted">
            TIPI une el traductor con la práctica: guardás las palabras que buscás y las repasás con ejercicios breves,
            justo antes de olvidarlas.
          </p>
          {authErrorMessage && <Alert tone="error">{authErrorMessage}</Alert>}
          {me.isPending ? (
            <LoadingState />
          ) : me.data ? (
            <div className="flex flex-wrap items-center gap-3">
              <LinkButton to="/app">Ir a mi panel</LinkButton>
              <span className="text-muted">Sesión iniciada como {me.data.displayName}.</span>
            </div>
          ) : (
            <SignIn />
          )}
        </section>

        <section aria-labelledby="how-title" className="flex flex-col gap-4">
          <h2 id="how-title" className="text-2xl font-bold">
            Cómo funciona
          </h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <Card className="h-full">
                  <p className="text-sm font-semibold text-accent">Paso {index + 1}</p>
                  <h3 className="mt-1 text-xl font-bold">{step.title}</h3>
                  <p className="mt-2 text-muted">{step.text}</p>
                </Card>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="example-title">
          <Card>
            <h2 id="example-title" className="text-xl font-bold">
              Un ejemplo
            </h2>
            <p className="mt-3">
              Lees <strong lang="en">«The dog started to bark at the mailman»</strong> y no conocés{' '}
              <strong lang="en">bark</strong>. Lo traducís (<em>ladrar</em>), lo guardás, y TIPI te lo vuelve a mostrar
              a los 5 minutos, después a las 8 horas, al día siguiente… cada vez más espaciado mientras lo recuerdes.
            </p>
          </Card>
        </section>
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-sm text-muted">
        TIPI guarda tu vocabulario y tu progreso para programar los repasos. No guardamos contraseñas: el ingreso es con
        Google.
      </footer>
    </>
  );
}

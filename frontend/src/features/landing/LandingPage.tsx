import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkPlus, Flame, Languages, Star, Target } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, buttonClass, LinkButton } from '../../components/Button';
import { Alert, Card, ErrorState, LoadingState } from '../../components/Feedback';
import { Wordmark } from '../../components/Logo';
import { API_BASE_URL, errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import { detectTimeZone } from '../../lib/format/dates';
import { AUTH_ERROR_MESSAGES } from '../../lib/labels';
import { useMe } from '../session/useMe';

const STEPS = [
  {
    title: 'Traducí',
    text: 'La palabra que te cruzaste hoy, con ejemplos.',
    icon: Languages,
    tone: 'bg-accent-soft text-accent-text',
  },
  { title: 'Guardá', text: 'Un toque y queda en tus palabras.', icon: BookmarkPlus, tone: 'bg-info-bg text-info' },
  {
    title: 'Practicá',
    text: 'Ejercicios cortos, justo a tiempo.',
    icon: Target,
    tone: 'bg-orange-soft text-orange-text',
  },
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
          La demo usa palabras de ejemplo, se marca como «Modo demo» y se borra a las 24 horas.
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
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5">
        <Wordmark />
      </header>
      <main id="main" className="mx-auto flex max-w-5xl flex-col gap-12 px-4 pb-16">
        <section
          className="grid items-center gap-8 pt-4 sm:pt-10 md:grid-cols-[1.2fr_1fr]"
          aria-labelledby="hero-title"
        >
          <div className="flex flex-col gap-5">
            <h1 id="hero-title" className="font-display text-4xl leading-tight font-semibold sm:text-5xl">
              Traducí algo hoy. <span className="text-accent-text">Practicalo para recordarlo.</span>
            </h1>
            <p className="max-w-xl text-lg text-muted">
              Guardá las palabras que buscás y repasalas con ejercicios cortos, justo antes de olvidarlas.
            </p>
            {authErrorMessage && <Alert tone="error">{authErrorMessage}</Alert>}
            {me.isPending ? (
              <LoadingState />
            ) : me.data ? (
              <div className="flex flex-wrap items-center gap-3">
                <LinkButton to="/app">Abrir TIPI</LinkButton>
                <span className="text-muted">Sesión iniciada como {me.data.displayName}.</span>
              </div>
            ) : (
              <SignIn />
            )}
          </div>
          <HeroIllustration />
        </section>

        <section aria-labelledby="how-title" className="flex flex-col gap-4">
          <h2 id="how-title" className="font-display text-2xl font-semibold">
            Así de simple
          </h2>
          <ol className="grid gap-4 sm:grid-cols-3">
            {STEPS.map(({ title, text, icon: Icon, tone }, index) => (
              <li key={title}>
                <Card className="flex h-full flex-col gap-3">
                  <span className={`grid size-14 place-items-center rounded-2xl ${tone}`}>
                    <Icon className="size-7" aria-hidden />
                  </span>
                  <h3 className="font-display text-xl font-semibold">
                    <span className="sr-only">Paso {index + 1}: </span>
                    {title}
                  </h3>
                  <p className="text-muted">{text}</p>
                </Card>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-sm text-muted">
        Sin contraseñas: entrás con Google. Guardamos tu vocabulario y tu progreso para programar los repasos.
      </footer>
    </>
  );
}

/** Ilustración (decorativa, sin controles): una palabra traducida que se repasa. */
function HeroIllustration() {
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-sm select-none">
      <div className="absolute -top-4 -right-2 rotate-6 rounded-[var(--radius-card)] bg-orange-soft px-5 py-4 shadow-[var(--shadow-card)]">
        <p className="flex items-center gap-1 font-display text-lg font-semibold text-orange-text">
          <Flame className="size-5" /> 3 días
        </p>
      </div>
      <div className="rounded-[var(--radius-card)] border border-line bg-surface p-6 shadow-[var(--shadow-card)]">
        <p className="text-muted" lang="en">
          bark
        </p>
        <p className="font-display text-4xl font-semibold text-accent-text">ladrar</p>
        <p className="mt-3 rounded-2xl border-l-4 border-vivid bg-surface-muted px-4 py-2" lang="en">
          The dog started to bark.
        </p>
        <div className="mt-4 flex gap-1">
          {[0, 1, 2].map((value) => (
            <Star key={value} className="size-8 fill-sun text-sun" />
          ))}
        </div>
      </div>
    </div>
  );
}

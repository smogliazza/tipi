import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router';
import { z } from 'zod';
import { Button } from '../../components/Button';
import { Wordmark } from '../../components/Logo';
import { Alert, Card, ErrorState, LoadingState } from '../../components/Feedback';
import { SelectField } from '../../components/Field';
import { PageHeading } from '../../components/PageHeading';
import { errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { Me } from '../../lib/api/types';
import { detectTimeZone, supportedTimeZones } from '../../lib/format/dates';
import { NotificationOffer } from '../notifications/NotificationOffer';
import { useOfferState } from '../notifications/notificationOffer';
import { useMe } from '../session/useMe';
import { languageName, useLanguages } from '../shared/useLanguages';

const languagesSchema = z
  .object({ nativeLanguage: z.string().min(1), learningLanguage: z.string().min(1) })
  .refine((value) => value.nativeLanguage !== value.learningLanguage, {
    path: ['learningLanguage'],
    message: 'Elegí un idioma distinto de tu idioma nativo.',
  });
type LanguagesForm = z.infer<typeof languagesSchema>;

function LanguagesStep({ me, total, onNext }: { me: Me; total: number; onNext: (value: LanguagesForm) => void }) {
  const languages = useLanguages();
  const form = useForm<LanguagesForm>({
    resolver: zodResolver(languagesSchema),
    defaultValues: {
      nativeLanguage: me.preferences.nativeLanguage,
      learningLanguage: me.preferences.learningLanguage,
    },
  });

  if (languages.isPending) return <LoadingState label="Cargando idiomas…" />;
  if (languages.isError) {
    return <ErrorState message={errorMessage(languages.error)} onRetry={() => void languages.refetch()} />;
  }

  return (
    <form onSubmit={form.handleSubmit(onNext)} noValidate className="flex flex-col gap-5">
      <h2 className="text-xl font-semibold">Paso 1 de {total} · Tus idiomas</h2>
      <SelectField label="Tu idioma nativo" {...form.register('nativeLanguage')}>
        {languages.data.data.map((language) => (
          <option key={language.code} value={language.code}>
            {language.name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="El idioma que estás aprendiendo"
        error={form.formState.errors.learningLanguage?.message}
        {...form.register('learningLanguage')}
      >
        {languages.data.data.map((language) => (
          <option key={language.code} value={language.code}>
            {language.name}
          </option>
        ))}
      </SelectField>
      <div>
        <Button type="submit">Continuar</Button>
      </div>
    </form>
  );
}

function ReviewStep({
  languages,
  total,
  onBack,
  onFinish,
  busy,
  error,
}: {
  languages: LanguagesForm;
  total: number;
  onBack: () => void;
  onFinish: (timezone: string) => void;
  busy: boolean;
  error: unknown;
}) {
  const names = useLanguages().data?.data;
  const [timezone, setTimezone] = useState(detectTimeZone);
  const zones = supportedTimeZones();

  return (
    <div className="flex flex-col gap-5">
      <h2 className="text-xl font-semibold">Paso 2 de {total} · Cómo funciona el repaso</h2>
      <p>
        Vas a aprender <strong>{languageName(names, languages.learningLanguage)}</strong> desde{' '}
        <strong>{languageName(names, languages.nativeLanguage)}</strong>.
      </p>
      <ol className="flex flex-col gap-2">
        {['A los 5 minutos', 'A las 8 horas', 'Al día siguiente… y cada vez más espaciado'].map((step, index) => (
          <li key={step} className="flex items-center gap-3 rounded-2xl bg-surface-muted px-4 py-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent font-display font-bold text-accent-contrast">
              {index + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
      <p className="text-muted">
        Cada palabra vuelve justo antes de que se te olvide. Si un día no practicás, no pasa nada.
      </p>
      <SelectField
        label="Tu zona horaria"
        hint="La detectamos con tu navegador."
        value={timezone}
        onChange={(event) => setTimezone(event.target.value)}
      >
        {(zones.includes(timezone) ? zones : [timezone, ...zones]).map((zone) => (
          <option key={zone} value={zone}>
            {zone}
          </option>
        ))}
      </SelectField>
      {Boolean(error) && <Alert tone="error">{errorMessage(error)}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={onBack} disabled={busy}>
          Volver
        </Button>
        <Button onClick={() => onFinish(timezone)} busy={busy} className="flex-1">
          Empezar
        </Button>
      </div>
    </div>
  );
}

/**
 * Onboarding (flujo A): idiomas, explicación del repaso + zona horaria y, si este dispositivo
 * puede recibirlos, el recordatorio diario (backlog 1). El tercer paso se saltea si no aplica.
 */
export function OnboardingPage() {
  const me = useMe().data;
  if (!me) return null;
  return <Onboarding me={me} />;
}

function Onboarding({ me }: { me: Me }) {
  const offer = useOfferState(me);
  const withReminders = offer === 'offer' || offer === 'install-ios';
  const total = withReminders ? 3 : 2;
  // Se fija al entrar al paso 3: activar cambia `me` y no debe volver a un paso anterior.
  const [reminders, setReminders] = useState<'offer' | 'install-ios' | null>(null);
  const navigate = useNavigate();
  const client = useQueryClient();
  const [languages, setLanguages] = useState<LanguagesForm | null>(null);

  const finish = useMutation({
    mutationFn: async ({ me: current, timezone }: { me: Me; timezone: string }) => {
      if (!languages) return current;
      await endpoints.updatePreferences({ ...current.preferences, ...languages });
      return endpoints.updateMe({ timezone, onboardingCompleted: true });
    },
    onSuccess: (updated) => {
      if (offer === 'offer' || offer === 'install-ios') setReminders(offer);
      client.setQueryData(queryKeys.me, updated);
      void client.invalidateQueries({ queryKey: queryKeys.vocabularyLists });
      if (!withReminders) void navigate('/app', { replace: true });
    },
  });

  if (me.onboardingCompleted && reminders === null) return <Navigate to="/app" replace />;

  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-10">
      <Wordmark />
      <PageHeading title={`¡Hola, ${me.displayName}!`} />
      <Card>
        {reminders ? (
          <NotificationOffer
            me={me}
            state={reminders}
            title="Paso 3 de 3 · ¿Te avisamos cuando tengas palabras para repasar?"
            onDone={() => void navigate('/app', { replace: true })}
          />
        ) : languages ? (
          <ReviewStep
            languages={languages}
            total={total}
            onBack={() => setLanguages(null)}
            onFinish={(timezone) => finish.mutate({ me, timezone })}
            busy={finish.isPending}
            error={finish.error}
          />
        ) : (
          <LanguagesStep me={me} total={total} onNext={setLanguages} />
        )}
      </Card>
    </main>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { Button, buttonClass } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Alert, Badge, Card, ErrorState, LoadingState } from '../../components/Feedback';
import { SelectField, TextField } from '../../components/Field';
import { PageHeading } from '../../components/PageHeading';
import { useToast } from '../../components/Toasts';
import { API_BASE_URL, errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { Me } from '../../lib/api/types';
import { formatDateTime, supportedTimeZones } from '../../lib/format/dates';
import { clearOfflineData } from '../../lib/pwa/serviceWorker';
import { LEVEL_LABELS } from '../../lib/labels';
import { playSound, useSoundsEnabled } from '../../lib/sound/sounds';
import { useMe } from '../session/useMe';
import { useLanguages } from '../shared/useLanguages';
import { NotificationsSection } from './NotificationsSection';

const preferencesSchema = z
  .object({
    nativeLanguage: z.string().min(1),
    learningLanguage: z.string().min(1),
    proficiencyLevel: z.string(),
    sessionSize: z.coerce.number().int().min(3, 'Mínimo 3.').max(20, 'Máximo 20.'),
    streaksEnabled: z.boolean(),
  })
  .refine((value) => value.nativeLanguage !== value.learningLanguage, {
    path: ['learningLanguage'],
    message: 'Elegí un idioma distinto de tu idioma nativo.',
  });
type PreferencesValues = z.input<typeof preferencesSchema>;
type PreferencesOutput = z.output<typeof preferencesSchema>;

function PreferencesSection({ me }: { me: Me }) {
  const client = useQueryClient();
  const { notify } = useToast();
  const languages = useLanguages();
  const form = useForm<PreferencesValues, unknown, PreferencesOutput>({
    resolver: zodResolver(preferencesSchema),
    defaultValues: {
      nativeLanguage: me.preferences.nativeLanguage,
      learningLanguage: me.preferences.learningLanguage,
      proficiencyLevel: me.preferences.proficiencyLevel ?? '',
      sessionSize: me.preferences.sessionSize,
      streaksEnabled: me.preferences.streaksEnabled,
    },
  });
  const save = useMutation({
    mutationFn: (values: PreferencesOutput) =>
      endpoints.updatePreferences({
        ...me.preferences,
        ...values,
        proficiencyLevel: (values.proficiencyLevel || null) as Me['preferences']['proficiencyLevel'],
      }),
    onSuccess: (preferences) => {
      client.setQueryData<Me | null>(queryKeys.me, (current) => (current ? { ...current, preferences } : current));
      notify('Preferencias guardadas.');
    },
  });

  return (
    <Card>
      <h2 className="mb-4 text-xl font-semibold">Idiomas y práctica</h2>
      {languages.isPending ? (
        <LoadingState label="Cargando idiomas…" />
      ) : languages.isError ? (
        <ErrorState message={errorMessage(languages.error)} onRetry={() => void languages.refetch()} />
      ) : (
        <form onSubmit={form.handleSubmit((values) => save.mutate(values))} noValidate className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Idioma nativo" {...form.register('nativeLanguage')}>
              {languages.data.data.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Idioma que aprendés"
              error={form.formState.errors.learningLanguage?.message}
              {...form.register('learningLanguage')}
            >
              {languages.data.data.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Nivel orientativo"
              hint="Ajusta la dificultad del contenido."
              {...form.register('proficiencyLevel')}
            >
              <option value="">Sin indicar</option>
              {Object.entries(LEVEL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Ejercicios por sesión"
              type="number"
              min={3}
              max={20}
              inputMode="numeric"
              hint="Entre 3 y 20."
              error={form.formState.errors.sessionSize?.message}
              {...form.register('sessionSize')}
            />
          </div>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              className="size-5 accent-[var(--tipi-accent)]"
              {...form.register('streaksEnabled')}
            />
            Mostrar rachas de días activos
          </label>
          {save.isError && <Alert tone="error">{errorMessage(save.error)}</Alert>}
          <div>
            <Button type="submit" busy={save.isPending}>
              Guardar preferencias
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

const profileSchema = z.object({
  displayName: z.string().trim().min(1, 'Escribí tu nombre.').max(120, 'Máximo 120 caracteres.'),
  timezone: z.string().min(1),
});
type ProfileValues = z.infer<typeof profileSchema>;

function ProfileSection({ me }: { me: Me }) {
  const client = useQueryClient();
  const { notify } = useToast();
  const zones = supportedTimeZones();
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { displayName: me.displayName, timezone: me.timezone },
  });
  const save = useMutation({
    mutationFn: endpoints.updateMe,
    onSuccess: (updated) => {
      client.setQueryData(queryKeys.me, updated);
      notify('Perfil actualizado.');
    },
  });
  return (
    <Card>
      <h2 className="mb-4 text-xl font-semibold">Perfil</h2>
      <form onSubmit={form.handleSubmit((values) => save.mutate(values))} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Nombre"
            error={form.formState.errors.displayName?.message}
            {...form.register('displayName')}
          />
          <SelectField
            label="Zona horaria"
            hint="Para mostrar fechas y horarios de repaso."
            {...form.register('timezone')}
          >
            {(zones.includes(me.timezone) ? zones : [me.timezone, ...zones]).map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </SelectField>
        </div>
        {me.email && <p className="text-muted">Email de la cuenta: {me.email}</p>}
        {save.isError && <Alert tone="error">{errorMessage(save.error)}</Alert>}
        <div>
          <Button type="submit" busy={save.isPending}>
            Guardar perfil
          </Button>
        </div>
      </form>
    </Card>
  );
}

function SessionsSection({ me }: { me: Me }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { notify } = useToast();
  const sessions = useQuery({ queryKey: queryKeys.sessions, queryFn: endpoints.sessions });
  const revoke = useMutation({
    mutationFn: endpoints.revokeSession,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.sessions });
      notify('Sesión cerrada en ese dispositivo.');
    },
    onError: (error) => notify(errorMessage(error), 'error'),
  });
  const logoutAll = useMutation({
    mutationFn: endpoints.logoutAll,
    onSettled: () => {
      void clearOfflineData();
      client.clear();
      client.setQueryData(queryKeys.me, null);
      void navigate('/', { replace: true });
    },
  });

  return (
    <Card>
      <h2 className="mb-4 text-xl font-semibold">Sesiones abiertas</h2>
      {sessions.isPending ? (
        <LoadingState />
      ) : sessions.isError ? (
        <ErrorState message={errorMessage(sessions.error)} onRetry={() => void sessions.refetch()} />
      ) : (
        <ul className="flex flex-col gap-3">
          {sessions.data.data.map((session) => (
            <li
              key={session.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3"
            >
              <span className="flex flex-col">
                <span className="font-medium">
                  {session.clientType === 'mobile' ? 'Aplicación móvil' : 'Navegador'}{' '}
                  {session.current && <Badge tone="ok">Este dispositivo</Badge>}
                </span>
                <span className="text-sm break-all text-muted">{session.userAgent ?? 'Dispositivo desconocido'}</span>
                <span className="text-sm text-muted">
                  Último uso: {formatDateTime(session.lastUsedAt, me.timezone)}
                </span>
              </span>
              {!session.current && (
                <Button
                  variant="secondary"
                  onClick={() => revoke.mutate(session.id)}
                  busy={revoke.isPending && revoke.variables === session.id}
                >
                  Cerrar esta sesión
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        <Button variant="secondary" onClick={() => logoutAll.mutate()} busy={logoutAll.isPending}>
          Cerrar sesión en todos los dispositivos
        </Button>
      </div>
    </Card>
  );
}

/** Portabilidad (P1-04, P1-07): descarga directa; la cookie de sesión viaja con el enlace. */
function ExportSection() {
  return (
    <Card>
      <h2 className="text-xl font-semibold">Descargar tus datos</h2>
      <p className="mt-2 text-muted">Una copia de todo lo tuyo. El CSV trae solo las palabras, para una planilla.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a className={buttonClass('secondary')} href={`${API_BASE_URL}/me/export?format=json`} download>
          Descargar todo (JSON)
        </a>
        <a className={buttonClass('secondary')} href={`${API_BASE_URL}/me/export?format=csv`} download>
          Descargar vocabulario (CSV)
        </a>
      </div>
    </Card>
  );
}

function DeleteAccountSection({ me }: { me: Me }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const remove = useMutation({
    mutationFn: endpoints.deleteMe,
    onSuccess: () => {
      void clearOfflineData();
      client.clear();
      client.setQueryData(queryKeys.me, null);
      void navigate('/', { replace: true });
    },
  });
  return (
    <Card>
      <h2 className="text-xl font-semibold">Eliminar cuenta</h2>
      <p className="mt-2 text-muted">Borra tu cuenta y todo lo que guardaste. No se puede deshacer.</p>
      <div className="mt-4">
        <Button variant="danger" onClick={() => setOpen(true)}>
          Eliminar mi cuenta
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) setConfirmation('');
        }}
        title="¿Eliminar tu cuenta?"
        description={
          me.isDemo
            ? 'Se borra la cuenta de demostración y sus datos de ejemplo.'
            : 'Se borran tu cuenta y todos tus datos. No se puede deshacer.'
        }
        confirmLabel="Eliminar definitivamente"
        confirmDisabled={confirmation !== 'ELIMINAR'}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      >
        <TextField
          label="Para confirmar, escribí ELIMINAR"
          autoComplete="off"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
        {remove.isError && (
          <div className="mt-3">
            <Alert tone="error">{errorMessage(remove.error)}</Alert>
          </div>
        )}
      </ConfirmDialog>
    </Card>
  );
}

/** Sonidos de las acciones: preferencia de este dispositivo (no viaja al servidor). */
function SoundsSection() {
  const [enabled, setEnabled] = useSoundsEnabled();
  return (
    <Card>
      <h2 className="mb-3 text-xl font-semibold">Sonidos</h2>
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-[var(--tipi-accent)]"
          checked={enabled}
          onChange={(event) => {
            setEnabled(event.target.checked);
            if (event.target.checked) playSound('correct');
          }}
        />
        Sonidos al guardar y al practicar
      </label>
      <p className="mt-1 text-sm text-muted">Solo en este dispositivo.</p>
    </Card>
  );
}

export function SettingsPage() {
  const me = useMe().data;
  if (!me) return null;
  return (
    <>
      <PageHeading title="Configuración" />
      <PreferencesSection me={me} />
      <ProfileSection me={me} />
      <NotificationsSection me={me} />
      <SoundsSection />
      <SessionsSection me={me} />
      <Card>
        <h2 className="text-xl font-semibold">Privacidad</h2>
        <ul className="mt-2 flex flex-col gap-1 text-muted">
          <li>Guardamos tu nombre, email, preferencias, palabras y respuestas.</li>
          <li>Nada de contraseñas ni tu dirección IP.</li>
          <li>Lo que traducís viaja al proveedor sin tus datos.</li>
        </ul>
      </Card>
      <ExportSection />
      <DeleteAccountSection me={me} />
    </>
  );
}

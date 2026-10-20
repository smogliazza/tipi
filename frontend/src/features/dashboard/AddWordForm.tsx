import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button } from '../../components/Button';
import { Alert } from '../../components/Feedback';
import { TextAreaField, TextField } from '../../components/Field';
import { useToast } from '../../components/Toasts';
import { ApiError, errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import { playSound } from '../../lib/sound/sounds';
import type { Me } from '../../lib/api/types';
import { languageName, useLanguages } from '../shared/useLanguages';

const notBlank = (max: number, label: string) =>
  z.string().trim().min(1, `Escribí ${label}.`).max(max, `Máximo ${max} caracteres.`);

const schema = z.object({
  term: notBlank(200, 'la palabra o expresión'),
  meaning: notBlank(300, 'el significado'),
  notes: z.string().trim().max(1000, 'Máximo 1000 caracteres.'),
});
type AddWordValues = z.infer<typeof schema>;

/** Guardar una palabra a mano (origen `manual`), sin pasar por el traductor. */
export function AddWordForm({ me }: { me: Me }) {
  const client = useQueryClient();
  const { notify } = useToast();
  const names = useLanguages().data?.data;
  const { learningLanguage, nativeLanguage } = me.preferences;
  const form = useForm<AddWordValues>({
    resolver: zodResolver(schema),
    defaultValues: { term: '', meaning: '', notes: '' },
  });

  const save = useMutation({
    mutationFn: (values: AddWordValues) =>
      endpoints.createVocabulary({
        term: values.term,
        meaning: values.meaning,
        notes: values.notes || null,
        learningLanguage,
        nativeLanguage,
        lookupDirection: 'to_native',
        origin: 'manual',
      }),
    onSuccess: (item) => {
      playSound('save');
      notify(`Guardaste «${item.term}». La vas a repasar en unos minutos.`);
      form.reset();
      void client.invalidateQueries({ queryKey: queryKeys.vocabularyLists });
    },
  });

  const existingId =
    save.error instanceof ApiError && save.error.code === 'vocabulary_already_exists'
      ? (save.error.details[0]?.existingId as string | undefined)
      : undefined;

  return (
    <form onSubmit={form.handleSubmit((values) => save.mutate(values))} noValidate className="flex flex-col gap-4">
      <p className="text-muted">
        De {languageName(names, learningLanguage)} a {languageName(names, nativeLanguage)}. Podés cambiar los idiomas en{' '}
        <Link to="/app/configuracion" className="text-accent-text underline">
          Configuración
        </Link>
        .
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={`Palabra o expresión (${languageName(names, learningLanguage)})`}
          autoComplete="off"
          lang={learningLanguage}
          error={form.formState.errors.term?.message}
          {...form.register('term')}
        />
        <TextField
          label={`Significado (${languageName(names, nativeLanguage)})`}
          autoComplete="off"
          lang={nativeLanguage}
          error={form.formState.errors.meaning?.message}
          {...form.register('meaning')}
        />
      </div>
      <TextAreaField
        label="Nota (opcional)"
        hint="Dónde la viste o algo que te ayude a recordarla."
        rows={2}
        error={form.formState.errors.notes?.message}
        {...form.register('notes')}
      />
      {save.isError &&
        (existingId ? (
          <Alert tone="warn">
            Ya tenés esa palabra guardada.{' '}
            <Link to={`/app/biblioteca/${existingId}`} className="underline">
              Verla en la biblioteca
            </Link>
          </Alert>
        ) : (
          <Alert tone="error">{errorMessage(save.error)}</Alert>
        ))}
      <div>
        <Button type="submit" busy={save.isPending}>
          Guardar para practicar
        </Button>
      </div>
    </form>
  );
}

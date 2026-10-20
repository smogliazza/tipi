import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Alert, Badge, Card, DemoBadge, EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { TextAreaField, TextField } from '../../components/Field';
import { PageHeading } from '../../components/PageHeading';
import { useToast } from '../../components/Toasts';
import { ApiError, errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { VocabularyDetail } from '../../lib/api/types';
import { formatDateTime, formatRelative } from '../../lib/format/dates';
import { STATUS_LABELS } from '../../lib/labels';
import { useMe } from '../session/useMe';
import { languageName, useLanguages } from '../shared/useLanguages';

const editSchema = z.object({
  meaning: z.string().trim().min(1, 'Escribí el significado.').max(300, 'Máximo 300 caracteres.'),
  notes: z.string().trim().max(1000, 'Máximo 1000 caracteres.'),
});
type EditValues = z.infer<typeof editSchema>;

function EditForm({ word, onDone }: { word: VocabularyDetail; onDone: () => void }) {
  const client = useQueryClient();
  const { notify } = useToast();
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    defaultValues: { meaning: word.meaning, notes: word.notes ?? '' },
  });
  const save = useMutation({
    mutationFn: (values: EditValues) =>
      endpoints.updateVocabulary(word.id, { meaning: values.meaning, notes: values.notes || null }),
    onSuccess: (updated) => {
      client.setQueryData(queryKeys.vocabularyItem(word.id), updated);
      void client.invalidateQueries({ queryKey: queryKeys.vocabularyLists });
      notify('Cambios guardados.');
      onDone();
    },
  });
  return (
    <form onSubmit={form.handleSubmit((values) => save.mutate(values))} noValidate className="flex flex-col gap-4">
      <TextField label="Significado" error={form.formState.errors.meaning?.message} {...form.register('meaning')} />
      <TextAreaField label="Nota" rows={3} error={form.formState.errors.notes?.message} {...form.register('notes')} />
      {save.isError && <Alert tone="error">{errorMessage(save.error)}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={save.isPending}>
          Guardar cambios
        </Button>
        <Button variant="secondary" onClick={onDone} disabled={save.isPending}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function Detail({ word, timezone }: { word: VocabularyDetail; timezone: string }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const { notify } = useToast();
  const names = useLanguages().data?.data;
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const archive = useMutation({
    mutationFn: (archived: boolean) => endpoints.updateVocabulary(word.id, { archived }),
    onSuccess: (updated) => {
      client.setQueryData(queryKeys.vocabularyItem(word.id), updated);
      void client.invalidateQueries({ queryKey: queryKeys.vocabularyLists });
      notify(updated.archived ? 'Palabra archivada: no se va a programar para repaso.' : 'Palabra reactivada.');
    },
    onError: (error) => notify(errorMessage(error), 'error'),
  });
  const remove = useMutation({
    mutationFn: () => endpoints.deleteVocabulary(word.id),
    onSuccess: () => {
      client.removeQueries({ queryKey: queryKeys.vocabularyItem(word.id) });
      void client.invalidateQueries({ queryKey: queryKeys.vocabularyLists });
      notify(`Eliminaste «${word.term}».`);
      void navigate('/app/biblioteca', { replace: true });
    },
  });

  const status = word.archived ? 'archived' : (word.review?.status ?? 'new');

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link to="/app/biblioteca" className="text-accent-text underline">
          ← Volver a mis palabras
        </Link>
        <PageHeading title={word.term}>
          <span lang={word.learningLanguage}>{word.term}</span>
        </PageHeading>
        <p className="text-xl" lang={word.nativeLanguage}>
          {word.meaning}
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge tone={status === 'mastered' ? 'ok' : 'info'}>{STATUS_LABELS[status]}</Badge>
          <Badge>
            {languageName(names, word.learningLanguage)} → {languageName(names, word.nativeLanguage)}
          </Badge>
          {word.origin === 'demo' && <DemoBadge />}
          {word.origin === 'manual' && <Badge>Agregada a mano</Badge>}
        </div>
      </div>

      <Card>
        {editing ? (
          <EditForm word={word} onDone={() => setEditing(false)} />
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold">Nota</h2>
              <p className="mt-1 whitespace-pre-line text-muted">{word.notes || 'Sin nota.'}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Editar significado o nota
              </Button>
              <Button variant="secondary" onClick={() => archive.mutate(!word.archived)} busy={archive.isPending}>
                {word.archived ? 'Reactivar repasos' : 'Archivar'}
              </Button>
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                Eliminar
              </Button>
            </div>
          </div>
        )}
      </Card>

      {word.senses.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold">Otros sentidos</h2>
          <ul className="mt-2 list-disc pl-5">
            {word.senses.map((sense) => (
              <li key={sense.meaning} lang={word.nativeLanguage}>
                {sense.meaning}
                {sense.note && <span className="text-muted"> — {sense.note}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="text-lg font-semibold">Ejemplos</h2>
        {word.examples.length === 0 ? (
          <p className="mt-1 text-muted">Sin ejemplos todavía.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-3">
            {word.examples.map((example) => (
              <li key={example.id}>
                <p lang={word.learningLanguage}>{example.sentence}</p>
                {example.translation && (
                  <p lang={word.nativeLanguage} className="text-muted">
                    {example.translation}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Repaso</h2>
        {word.archived ? (
          <p className="mt-1 text-muted">Archivada: no se programa para repaso.</p>
        ) : word.review ? (
          <dl className="mt-2 grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-muted">Próximo repaso</dt>
              <dd>
                {formatDateTime(word.review.nextReviewAt, timezone)} ({formatRelative(word.review.nextReviewAt)})
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Repasos</dt>
              <dd>
                {word.review.reviewCount} ({word.review.correctCount} correctos)
              </dd>
            </div>
          </dl>
        ) : null}
        <h3 className="mt-4 font-semibold">Historial</h3>
        {word.recentAttempts.length === 0 ? (
          <p className="mt-1 text-muted">Todavía no practicaste esta palabra.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {word.recentAttempts.map((attempt) => (
              <li key={attempt.id}>
                {formatDateTime(attempt.answeredAt, timezone)} · {attempt.isCorrect ? 'Correcta' : 'Incorrecta'}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`¿Eliminar «${word.term}»?`}
        description="Se borran la palabra, sus ejemplos y su historial de repasos. No se puede deshacer. Si solo querés dejar de repasarla, archivala."
        confirmLabel="Eliminar definitivamente"
        onConfirm={() => remove.mutate()}
        busy={remove.isPending}
      >
        {remove.isError && <Alert tone="error">{errorMessage(remove.error)}</Alert>}
      </ConfirmDialog>
    </>
  );
}

export function WordDetailPage() {
  const { id = '' } = useParams();
  const me = useMe().data;
  const word = useQuery({ queryKey: queryKeys.vocabularyItem(id), queryFn: () => endpoints.vocabularyItem(id) });

  if (word.isPending) return <LoadingState label="Cargando la palabra…" />;
  if (word.isError) {
    if (word.error instanceof ApiError && word.error.status === 404) {
      return (
        <>
          <PageHeading title="Palabra no encontrada" />
          <EmptyState title="No encontramos esa palabra">
            <p className="text-muted">Puede que la hayas eliminado.</p>
            <Link to="/app/biblioteca" className="text-accent-text underline">
              Volver a mis palabras
            </Link>
          </EmptyState>
        </>
      );
    }
    return <ErrorState message={errorMessage(word.error)} onRetry={() => void word.refetch()} />;
  }
  return <Detail word={word.data} timezone={me?.timezone ?? 'UTC'} />;
}

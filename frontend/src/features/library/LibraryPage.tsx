import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button, LinkButton } from '../../components/Button';
import { Card, EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { SelectField, TextField } from '../../components/Field';
import { PageHeading } from '../../components/PageHeading';
import { errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys, type VocabularyQuery } from '../../lib/api/endpoints';
import { STATUS_LABELS } from '../../lib/labels';
import { useLanguages } from '../shared/useLanguages';
import { WordListItem } from '../vocabulary/WordListItem';

const PAGE_SIZE = 20;
const SEARCH_DELAY_MS = 300;
const FILTER_KEYS = ['q', 'learningLanguage', 'status', 'due', 'sort'] as const;

function readQuery(params: URLSearchParams): VocabularyQuery {
  const query: VocabularyQuery = { page: Math.max(1, Number(params.get('page')) || 1), pageSize: PAGE_SIZE };
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value) query[key] = value;
  }
  return query;
}

/** Biblioteca (flujo D): búsqueda, filtros y orden sincronizados con la URL. */
export function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const languages = useLanguages();
  const [search, setSearch] = useState(query.q ?? '');

  const list = useQuery({
    queryKey: queryKeys.vocabularyList(query),
    queryFn: () => endpoints.vocabulary(query),
    placeholderData: keepPreviousData,
  });

  const update = (changes: Record<string, string | undefined>): void => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        if (!('page' in changes)) next.delete('page');
        return next;
      },
      { replace: true },
    );
  };

  // Búsqueda con espera breve: no consulta en cada tecla.
  useEffect(() => {
    if (search === (query.q ?? '')) return;
    const timer = setTimeout(() => update({ q: search.trim() || undefined }), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo reacciona al texto escrito
  }, [search]);

  const hasFilters = FILTER_KEYS.some((key) => key !== 'sort' && params.get(key));
  const total = list.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = query.page ?? 1;

  return (
    <>
      <PageHeading title="Mis palabras" />

      <Card>
        <form
          role="search"
          onSubmit={(event) => event.preventDefault()}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="sm:col-span-2 lg:col-span-4">
            <TextField
              label="Buscar"
              type="search"
              placeholder="Palabra o significado"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <SelectField
            label="Estado"
            value={query.status ?? ''}
            onChange={(event) => update({ status: event.target.value || undefined })}
          >
            <option value="">Todos (sin archivadas)</option>
            {(['new', 'learning', 'reviewing', 'mastered', 'archived'] as const).map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Próxima práctica"
            value={query.due ?? ''}
            onChange={(event) => update({ due: event.target.value || undefined })}
          >
            <option value="">Cualquiera</option>
            <option value="overdue">Para repasar ahora</option>
            <option value="today">Hoy</option>
            <option value="week">Esta semana</option>
          </SelectField>
          <SelectField
            label="Idioma"
            value={query.learningLanguage ?? ''}
            onChange={(event) => update({ learningLanguage: event.target.value || undefined })}
          >
            <option value="">Todos</option>
            {languages.data?.data.map((language) => (
              <option key={language.code} value={language.code}>
                {language.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Ordenar por"
            value={query.sort ?? 'recent'}
            onChange={(event) => update({ sort: event.target.value === 'recent' ? undefined : event.target.value })}
          >
            <option value="recent">Más recientes</option>
            <option value="next_review">Próximo repaso</option>
            <option value="alphabetical">Alfabético</option>
          </SelectField>
        </form>
      </Card>

      <Card>
        {list.isPending ? (
          <LoadingState label="Cargando tu biblioteca…" />
        ) : list.isError ? (
          <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
        ) : total === 0 ? (
          hasFilters ? (
            <EmptyState title="No hay palabras con estos filtros">
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setParams(new URLSearchParams(), { replace: true });
                }}
              >
                Quitar filtros
              </Button>
            </EmptyState>
          ) : (
            <EmptyState title="Tu biblioteca está vacía">
              <p className="text-muted">Las palabras que guardes van a aparecer acá.</p>
              <LinkButton to="/app">Agregar una palabra</LinkButton>
            </EmptyState>
          )
        ) : (
          <>
            <p className="mb-2 text-muted" aria-live="polite">
              {total === 1 ? '1 palabra' : `${total} palabras`}
              {list.isFetching && ' · actualizando…'}
            </p>
            <ul aria-label="Palabras" className="flex flex-col gap-1">
              {list.data.data.map((item) => (
                <WordListItem key={item.id} item={item} />
              ))}
            </ul>
            {pages > 1 && (
              <nav aria-label="Paginación" className="mt-4 flex flex-wrap items-center gap-3">
                <Button variant="secondary" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>
                  Anterior
                </Button>
                <span>
                  Página {page} de {pages}
                </span>
                <Button variant="secondary" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>
                  Siguiente
                </Button>
              </nav>
            )}
          </>
        )}
      </Card>
    </>
  );
}

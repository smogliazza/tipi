import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { LinkButton } from '../../components/Button';
import { Card, EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { PageHeading } from '../../components/PageHeading';
import { errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys, type VocabularyQuery } from '../../lib/api/endpoints';
import { useMe } from '../session/useMe';
import { WordListItem } from '../vocabulary/WordListItem';
import { AddWordForm } from './AddWordForm';
import { Translator } from './Translator';

const DUE_QUERY: VocabularyQuery = { due: 'overdue', pageSize: 1 };
const RECENT_QUERY: VocabularyQuery = { pageSize: 5, sort: 'recent' };

function DueSummary() {
  const due = useQuery({
    queryKey: queryKeys.vocabularyList(DUE_QUERY),
    queryFn: () => endpoints.vocabulary(DUE_QUERY),
  });
  if (due.isPending) return <LoadingState label="Contando tus repasos…" />;
  if (due.isError) return <ErrorState message={errorMessage(due.error)} onRetry={() => void due.refetch()} />;
  const count = due.data.meta.total;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg">
        {count === 0
          ? 'No tenés palabras para repasar ahora. ¡Buen trabajo!'
          : count === 1
            ? 'Tenés 1 palabra para repasar.'
            : `Tenés ${count} palabras para repasar.`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {count > 0 ? (
          <>
            <LinkButton to="/app/practica">Practicar ahora</LinkButton>
            <Link to="/app/biblioteca?due=overdue" className="text-accent underline">
              Ver cuáles son
            </Link>
          </>
        ) : (
          <LinkButton to="/app/practica" variant="secondary">
            Practicar igual
          </LinkButton>
        )}
      </div>
    </div>
  );
}

function RecentWords() {
  const recent = useQuery({
    queryKey: queryKeys.vocabularyList(RECENT_QUERY),
    queryFn: () => endpoints.vocabulary(RECENT_QUERY),
  });
  if (recent.isPending) return <LoadingState />;
  if (recent.isError) return <ErrorState message={errorMessage(recent.error)} onRetry={() => void recent.refetch()} />;
  if (recent.data.data.length === 0) {
    return (
      <EmptyState title="Todavía no guardaste palabras">
        <p className="text-muted">Traducí una palabra y guardala, o agregala a mano.</p>
      </EmptyState>
    );
  }
  return (
    <>
      <ul>
        {recent.data.data.map((item) => (
          <WordListItem key={item.id} item={item} />
        ))}
      </ul>
      {recent.data.meta.total > recent.data.data.length && (
        <LinkButton to="/app/biblioteca" variant="secondary" className="mt-4">
          Ver toda la biblioteca ({recent.data.meta.total})
        </LinkButton>
      )}
    </>
  );
}

export function DashboardPage() {
  const me = useMe().data;
  if (!me) return null;
  return (
    <>
      <PageHeading title="Inicio">Hola, {me.displayName}</PageHeading>

      <Card>
        <h2 className="mb-3 text-xl font-semibold">Para repasar</h2>
        <DueSummary />
      </Card>

      <Card>
        <h2 className="mb-3 text-xl font-semibold">Traductor</h2>
        <Translator me={me} />
      </Card>

      <Card>
        <h2 className="mb-3 text-xl font-semibold">Agregar una palabra a mano</h2>
        <AddWordForm me={me} />
      </Card>

      <Card>
        <h2 className="mb-3 text-xl font-semibold">Guardadas recientemente</h2>
        <RecentWords />
      </Card>
    </>
  );
}

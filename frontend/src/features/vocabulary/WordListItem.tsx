import { Link } from 'react-router';
import { Badge, DemoBadge } from '../../components/Feedback';
import type { VocabularyItem } from '../../lib/api/types';
import { formatRelative } from '../../lib/format/dates';
import { STATUS_LABELS } from '../../lib/labels';

/** Fila de una palabra (biblioteca y recientes). */
export function WordListItem({ item }: { item: VocabularyItem }) {
  const status = item.archived ? 'archived' : (item.review?.status ?? 'new');
  const due = !item.archived && item.review ? new Date(item.review.nextReviewAt) <= new Date() : false;
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        to={`/app/biblioteca/${item.id}`}
        className="flex flex-wrap items-center justify-between gap-2 px-1 py-3 hover:bg-surface-muted"
      >
        <span className="flex min-w-0 flex-col">
          <span lang={item.learningLanguage} className="font-semibold">
            {item.term}
          </span>
          <span lang={item.nativeLanguage} className="text-muted">
            {item.meaning}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2 text-sm">
          {item.origin === 'demo' && <DemoBadge />}
          <Badge tone={status === 'mastered' ? 'ok' : status === 'archived' ? 'neutral' : 'info'}>
            {STATUS_LABELS[status]}
          </Badge>
          {item.review && !item.archived && (
            <span className={due ? 'font-semibold text-warn' : 'text-muted'}>
              {due ? 'Para repasar' : `Próximo repaso ${formatRelative(item.review.nextReviewAt)}`}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

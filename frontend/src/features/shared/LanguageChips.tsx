import type { ReviewSummaryStats } from '../../lib/api/types';
import { languageName, useLanguages } from './useLanguages';

interface LanguageChipsProps {
  label: string;
  byLanguage: ReviewSummaryStats['byLanguage'];
  /** `null` = todos los idiomas. */
  value: string | null;
  onChange: (value: string | null) => void;
  /** Qué número mostrar en cada chip. */
  count: 'dueNow' | 'totalWords';
}

/**
 * Elegir un idioma (o todos) para practicar o ver el progreso (ADR-0020). Solo aparece si hay
 * palabras en más de un idioma: con uno solo no hay nada que elegir.
 */
export function LanguageChips({ label, byLanguage, value, onChange, count }: LanguageChipsProps) {
  const names = useLanguages().data?.data;
  if (byLanguage.length < 2) return null;
  const total = byLanguage.reduce((sum, row) => sum + row[count], 0);
  const options = [
    { code: null, name: 'Todos', amount: total },
    ...byLanguage.map((row) => ({
      code: row.learningLanguage,
      name: languageName(names, row.learningLanguage),
      amount: row[count],
    })),
  ];
  const unit = count === 'dueNow' ? 'para practicar' : 'palabras';
  return (
    <div role="group" aria-label={label} className="flex flex-wrap justify-center gap-2">
      {options.map((option) => {
        const selected = option.code === value;
        return (
          <button
            key={option.code ?? 'all'}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.code)}
            className={`flex min-h-11 items-center gap-2 rounded-full border-2 px-4 font-display font-semibold capitalize transition-colors ${
              selected
                ? 'border-accent bg-accent-soft text-accent-text'
                : 'border-line bg-surface text-ink hover:bg-surface-muted'
            }`}
          >
            {option.name}
            <span
              className={`min-w-6 rounded-full px-1.5 text-center text-sm leading-6 ${
                selected ? 'bg-accent text-accent-contrast' : 'bg-surface-muted text-muted'
              }`}
            >
              {option.amount}
              <span className="sr-only"> {unit}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
